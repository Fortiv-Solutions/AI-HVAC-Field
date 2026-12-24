import { beforeEach, describe, expect, it } from 'vitest'
import { branchTable, buildReport, moneyOwed } from './report'
import { inBranch } from './scope'
import { getWorkspace, resetWorkspace, usePrefs } from './store'
import * as a from './actions'
import { conflictFor, customerHeat, groupCustomers, isOpenQuote, isUnpaid, jobsOn, lateTotal, linesTotal, openSlots, pipelineJobs, techStatus, toChase, unpaidTotal, visitDueIn } from './select'
import { TODAY, clock, yearsOld } from '@/lib/dates'
import { sum } from '@/lib/format'

const w = getWorkspace
const job = (name: string, stage?: string) => {
  const c = w().customers.find((x) => x.name === name)!
  return w().jobs.find((j) => j.customerId === c.id && (stage ? j.stage === stage : j.stage !== 'paid' && j.stage !== 'lost'))!
}
beforeEach(resetWorkspace)

describe('sample data matches the reference figures', () => {
  it('has the published counts and totals', () => {
    const p = pipelineJobs(w().jobs)
    expect(w().customers).toHaveLength(142)
    expect(p).toHaveLength(31)
    expect(sum(p, (j) => j.value)).toBe(87_124)
    expect(unpaidTotal(w())).toBe(13_613)
    expect(lateTotal(w())).toBe(6_494)
    expect(sum(toChase(w()), (x) => x.amount)).toBe(27_364)
    expect(toChase(w())).toHaveLength(6)
    expect(w().quotes.filter(isOpenQuote)).toHaveLength(6)
    const g = groupCustomers(w())
    expect([g.late.length, g.due.length, g.rest.length]).toEqual([3, 4, 135])
    expect(jobsOn(w().jobs, TODAY)).toHaveLength(10)
  })
  it('keeps references, ids and money consistent', () => {
    const ids = new Set(w().customers.map((c) => c.id))
    const jobs = new Map(w().jobs.map((j) => [j.id, j]))
    expect(ids.size).toBe(142)
    expect(jobs.size).toBe(w().jobs.length)
    expect(w().jobs.every((j) => ids.has(j.customerId))).toBe(true)
    for (const list of [w().quotes, w().invoices]) {
      expect(new Set(list.map((x) => x.number)).size).toBe(list.length)
      for (const x of list) expect(linesTotal(x.lines)).toBe(jobs.get(x.jobId)!.value)
    }
    for (const i of w().invoices) {
      if (i.paid) { expect(i.paid <= TODAY).toBe(true); expect(i.paid >= i.sent!).toBe(true) }
    }
  })
  it('never double-books a technician', () => {
    for (const j of w().jobs) if (j.techId && j.date) expect(conflictFor(w().jobs, j.techId, j.date, j.start!, j.end!, j.id)).toBeNull()
  })
  it('reads Priya Raman the way the reference does', () => {
    const c = w().customers.find((x) => x.name === 'Priya Raman')!
    expect(c.equipment.map((e) => yearsOld(e.installed))).toEqual([14, 6, 11, 2])
    expect(sum(w().jobs.filter((j) => j.customerId === c.id), (j) => j.value)).toBe(1792)
  })
})

describe('dispatch', () => {
  it('suggests Dana at 11:30, six minutes away', () => {
    const [s] = openSlots(w(), job('Ruth Adams'), 120)
    expect([s.tech.id, clock(s.start), s.minutesAway]).toEqual(['dana', '11:30', 6])
  })
  it('reports technician status', () => {
    expect(techStatus(w(), 'joel', clock).text).toBe('40 min late to Ivy Carter')
    expect(techStatus(w(), 'marcus', clock).text).toBe('Nina Cooper until 12')
  })
  it('books a lead and wins its slot', () => {
    a.bookJob(job('Ruth Adams').id, 'dana', TODAY, 690, 810)
    expect(job('Ruth Adams').stage).toBe('scheduled')
    expect(conflictFor(w().jobs, 'dana', TODAY, 700, 720)).not.toBeNull()
    expect(customerHeat(w(), 'ruth-adams')).toBe('lit')
  })
})

describe('call to cash', () => {
  it('walks a lead through to paid', () => {
    const id = job('Hugo Lane').id
    a.moveJob(id, 'quoted')
    const q = w().quotes.find((x) => x.jobId === id)!
    expect([q.status, linesTotal(q.lines)]).toEqual(['sent', 6800])
    a.acceptQuote(q.number, 'Hugo Lane')
    a.bookJob(id, 'ana', '2027-01-18', 480, 900)
    a.moveJob(id, 'onsite')
    a.moveJob(id, 'toinvoice')
    const i = w().invoices.find((x) => x.jobId === id)!
    expect([i.sent, linesTotal(i.lines)]).toEqual([null, 6800])
    a.sendInvoices([i.number])
    expect(isUnpaid(w().invoices.find((x) => x.jobId === id)!)).toBe(true)
    a.payInvoice(i.number)
    expect(a.findJob(w(), id)!.stage).toBe('paid')
  })
  it('drops a reminded invoice and a followed-up quote from the chase list', () => {
    a.remindInvoice('1041')
    a.followUpQuote(toChase(w()).find((x) => x.kind === 'quote')!.id)
    expect(toChase(w())).toHaveLength(4)
    expect(unpaidTotal(w())).toBe(13_613)
  })
  it('removes everything belonging to a deleted customer', () => {
    a.deleteCustomer('priya-raman')
    expect(w().jobs.some((j) => j.customerId === 'priya-raman')).toBe(false)
    expect(unpaidTotal(w())).toBe(13_613 - 864)
  })
  it('books a plan visit and moves the next one forward', () => {
    a.bookVisit('corner-pharmacy', 'ana', '2027-01-18', 480, 600)
    expect(visitDueIn(w().customers.find((c) => c.id === 'corner-pharmacy')!)).toBeGreaterThan(80)
  })
})

describe('office rules', () => {
  const as = (userId: string) => usePrefs.setState({ userId })
  beforeEach(() => as('nora'))
  const total = (x: { lines: { amount: number }[] }) => linesTotal(x.lines)

  it('holds a large quote from someone who cannot approve, and lets a small one through', () => {
    as('devon')
    const id = job('Mina Patel').id
    a.saveQuote(id, [{ id: 'l', label: 'Work', amount: 4001 }], true)
    expect(w().quotes.find((q) => q.jobId === id)).toMatchObject({ status: 'review', sent: null, review: { by: 'Devon Hale' } })
    expect(a.findJob(w(), id)!.stage).toBe('lead')
    a.saveQuote(id, [{ id: 'l', label: 'Work', amount: 4000 }], true)
    expect(w().quotes.find((q) => q.jobId === id)!.status).toBe('sent')
  })
  it('blocks every way around a waiting quote', () => {
    as('devon')
    const id = job('Hugo Lane').id, before = w()
    a.moveJob(id, 'quoted'); a.moveJob(id, 'scheduled'); a.moveJob(id, 'paid')
    a.bookJob(id, 'ana', '2027-01-18', 480, 900)
    a.approveQuote(w().quotes.find((q) => q.jobId === id)!.number)
    a.approveOrder('PO-120')
    expect(w()).toEqual(before)
  })
  it('puts received parts on the shelf once', () => {
    const belt = () => w().parts.find((p) => p.id === 'db-48')!.stock.warehouse
    a.receiveOrder('PO-119'); a.receiveOrder('PO-119')
    expect(belt()).toBe(27)
  })
  it('never moves or uses more parts than a place holds', () => {
    const before = w()
    a.movePart('hs-90', 'warehouse', 'ana', 2)
    a.usePartOnJob(job('Bluebird Café', 'onsite').id, 'hs-90', 1)
    expect(w().parts.find((p) => p.id === 'hs-90')).toEqual(before.parts.find((p) => p.id === 'hs-90'))
  })
  it('splits every record between branches with nothing lost', () => {
    const parts = w().branches.map((b) => inBranch(w(), b.id))
    for (const k of ['customers', 'jobs', 'quotes', 'invoices'] as const) expect(sum(parts, (p) => p[k].length)).toBe(w()[k].length)
    expect(sum(parts, unpaidTotal)).toBe(13_613)
    expect(sum(moneyOwed(w()), (o) => o.total)).toBe(13_613)
    expect(sum(branchTable(w(), 12, null), (b) => b.received)).toBe(buildReport(w(), 12, null).total)
  })
  it('keeps one admin, whatever is asked', () => {
    a.removePerson('nora')
    expect(w().people.some((p) => p.id === 'nora')).toBe(true)
  })
  it('seeds a history that points at real records', () => {
    expect(w().activity.length).toBeGreaterThan(40)
    for (const e of w().activity) { expect(e.at < TODAY || e.min <= 640).toBe(true); const n = /^\/(quotes|invoices)\/(.+)$/.exec(e.to ?? ''); if (n) expect(w()[n[1] as 'quotes'].some((x) => x.number === n[2])).toBe(true) }
    expect(w().quotes.filter((q) => q.status === 'review').map(total)).toEqual([6800, 4900])
  })
})
