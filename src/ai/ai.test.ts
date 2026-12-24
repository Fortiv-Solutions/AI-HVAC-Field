import { beforeEach, describe, expect, it } from 'vitest'
import { can } from '@/data/access'
import { inBranch } from '@/data/scope'
import { linesTotal } from '@/data/select'
import { getWorkspace, resetWorkspace, usePrefs, useData } from '@/data/store'
import { TODAY } from '@/lib/dates'
import { sum } from '@/lib/format'
import { draftMessage } from './draft'
import { forecast, planToday, winChance } from './insights'
import { readJob } from './intake'
import { answer } from './local'
import { findDay, findMoney, findTime } from './parse'
import { approve, look } from './proposals'
import { TOOLS, runTool } from './tools'
import type { Ctx, Proposal } from './types'

const w = getWorkspace
const ctx = (about?: string): Ctx => ({ full: w(), w: inBranch(w(), usePrefs.getState().branch), can, about })
const say = (text: string, about?: string) => answer(text, ctx(about))
const read = (text: string) => readJob(w(), w(), text)
beforeEach(() => { resetWorkspace(); usePrefs.setState({ userId: 'nora', branch: 'all' }) })

describe('reading words', () => {
  it('finds days, times and money', () => {
    expect([findDay('today'), findDay('tomorrow'), findDay('on monday')]).toEqual([TODAY, '2027-01-15', '2027-01-18'])
    expect(findTime('at 2')?.at).toBe(14 * 60)
    expect(findTime('after 9:30 am')?.at).toBe(570)
    expect(findMoney('a quote for $8,200')).toBe(8200)
    expect(findDay('no day in here')).toBeNull()
  })
  it('fills in a job for someone known', () => {
    const d = read('Hi it’s Ruth Adams, no heat since last night, can someone come today?')
    expect([w().customers.find((c) => c.id === d.customerId)?.name, d.typeId, d.urgent]).toEqual(['Ruth Adams', 'noheat', true])
  })
  it('does not ask for today when they said another day', () => {
    const d = read('Ruth Adams here, no heat, can someone come tomorrow after 1pm?')
    expect([d.urgent, d.booking?.date]).toEqual([false, '2027-01-15'])
    expect(d.booking!.start).toBeGreaterThanOrEqual(13 * 60)
  })
  it('keeps a new caller’s name and phone', () => {
    const d = read('My name is Ines Moreau, 612 555 0199. My water heater is leaking.')
    expect([d.customerId, d.newName, d.phone]).toEqual([null, 'Ines Moreau', '612 555 0199'])
  })
})

describe('built-in answers', () => {
  it('answers from the records', () => {
    expect(say('Who owes us money?').text).toContain('$13,613')
    expect(say('how many customers do we have').text).toContain('142')
    expect(say('is ana free friday').text).toMatch(/^Yes\. Ana is free tomorrow/)
  })
  it('never turns a question into a change', () => {
    for (const q of ['Who has paid?', 'Which invoices are paid?', 'how many jobs are open', 'thanks']) expect(say(q).proposals ?? []).toEqual([])
  })
  it('will not cancel or delete, and says so', () => {
    const r = say('cancel the plan for priya')
    expect([r.proposals, r.text.startsWith('I do not cancel or delete')]).toEqual([undefined, true])
  })
  it('remembers who the last answer was about', () => {
    const first = say('tell me about priya raman')
    expect(say('remind them', first.about).proposals).toMatchObject([{ kind: 'remind', number: '1046' }])
  })
  it('stays inside the role and the branch', () => {
    usePrefs.setState({ userId: 'devon' })
    expect(say('What money came in last month?').text).not.toMatch(/\$/)
    usePrefs.setState({ userId: 'nora', branch: w().branches[1].id })
    const mine = new Set(ctx().w.invoices.map((i) => i.number))
    for (const p of say('Remind everyone who is late').proposals ?? []) expect(mine.has((p as { number: string }).number)).toBe(true)
  })
})

describe('plans and estimates', () => {
  it('puts the person without heat first and never offers one gap twice', () => {
    const steps = planToday(ctx())
    expect(steps[0].title).toBe('Send Dana to Ruth Adams')
    const slots = steps.flatMap((s) => s.proposals).flatMap((p) => ('techId' in p ? [p] : []))
    for (const a of slots) for (const b of slots) if (a !== b && a.techId === b.techId && a.date === b.date) expect(a.end <= b.start || b.end <= a.start).toBe(true)
  })
  it('expects no more money than is owed', () => {
    const f = forecast(w())
    expect(sum(f.weeks, (x) => x.total)).toBeCloseTo(f.total)
    expect(f.total).toBeLessThanOrEqual(f.owed)
    expect(f.owed).toBe(sum(w().invoices.filter((i) => !i.paid), (i) => linesTotal(i.lines)))
  })
  it('gives older quotes a lower chance', () => {
    const [old, fresh] = ['Q-402', 'Q-406'].map((n) => winChance(w(), w().quotes.find((q) => q.number === n)!)!.percent)
    expect(old).toBeLessThan(fresh)
  })
  it('writes messages with the real amount, number and sender', () => {
    for (const tone of ['friendly', 'plain', 'firm'] as const) {
      const d = draftMessage(w(), 'invoice', '1041', tone, 'Nora Ellis')!
      for (const part of ['$3,480', '1041', 'Nora Ellis']) expect(d.body).toContain(part)
    }
  })
})

describe('approving', () => {
  const late: Proposal[] = ['1041', '1046'].map((number) => ({ kind: 'remind', number, message: 'Please pay.' }))
  it('changes nothing until approved, then records one step', () => {
    const before = w(), n = before.activity.length
    look(w(), late[0])
    expect(w()).toBe(before)
    expect(approve(late)).toBeNull()
    expect(w().activity.length).toBe(n + 1)
    expect(late.map((p) => look(w(), p).closed)).toEqual(['Already contacted today', 'Already contacted today'])
    expect(w().jobs.find((j) => j.id === w().invoices.find((i) => i.number === '1041')!.jobId)!.log.at(-1)?.body).toBe('Please pay.')
    expect(approve(late)).toBe('Nothing left to do here.')
  })
  it('sends a large order for approval when the person has a limit', () => {
    usePrefs.setState({ userId: 'devon' })
    const part = w().parts[0], p: Proposal = { kind: 'order', supplier: part.supplier, lines: [{ partId: part.id, qty: 100, cost: Math.max(part.cost, 20) }] }
    expect(look(w(), p).action).toBe('Send for approval')
    approve([p])
    expect(w().orders.filter((o) => o.by === 'Devon Hale' && o.status === 'review').length).toBeGreaterThan(0)
  })
})

describe('the tools Claude gets', () => {
  it('refuses bad input instead of guessing', () => {
    for (const [name, input] of [['propose_reminder', { invoice_number: '1041' }], ['propose_reminder', { invoice_number: '9999', message: 'x' }], ['propose_order', { part_id: w().parts[0].id, quantity: 2.5 }], ['propose_order', { part_id: w().parts[0].id, quantity: 9999 }], ['find_customer', { query: 5 }], ['find_customer', { query: 'a', extra: 1 }], ['list_invoices', { which: 'all' }], ['get_schedule', null], ['delete_everything', {}]] as [string, unknown][])
      expect(runTool(name, input, ctx()), `${name} ${JSON.stringify(input)}`).toMatchObject({ error: true, proposals: [] })
    const past = { job_id: w().jobs.at(-1)!.id, technician_id: 'dana', date: '2026-01-01', start: '09:00', minutes: 60 }
    expect(runTool('propose_booking', past, ctx()).error).toBe(true)
  })
  it('never changes a record, whatever it is asked', () => {
    const before = w()
    const r = runTool('propose_reminder', { invoice_number: '1041', message: 'Hello' }, ctx())
    expect(r.proposals).toHaveLength(1)
    for (const t of TOOLS) runTool(t.name, { date: TODAY, minutes: 120, months: 12, which: 'late', query: 'priya', customer_id: 'priya-raman' }, ctx())
    expect(useData.getState().w).toBe(before)
  })
  it('holds reports and orders back from roles without them', () => {
    usePrefs.setState({ userId: 'devon' }); expect(runTool('get_report', { months: 12 }, ctx()).error).toBe(true)
    usePrefs.setState({ userId: 'mira' }); expect(runTool('propose_order', { part_id: w().parts[0].id, quantity: 2 }, ctx()).error).toBe(true)
  })
  it('has a complete schema for every tool', () => {
    for (const t of TOOLS) { expect(t.input_schema.additionalProperties).toBe(false); for (const r of t.input_schema.required) expect(t.input_schema.properties[r], `${t.name}.${r}`).toBeDefined() }
  })
})
