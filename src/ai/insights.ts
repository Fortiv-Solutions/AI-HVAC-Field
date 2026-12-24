import type { Customer, Invoice, Job, Quote, Workspace } from '@/data/types'
import { equipmentLife, usualParts } from '@/data/config'
import { customerMap, daysLate, invoiceByJob, isCold, isLate, isServiceDue, isUnpaid, isWorn, jobMap, jobsByCustomer, linesTotal, nextOpening, oldestWorn, visitDueIn, waitingCalls, type Slot } from '@/data/select'
import { waitingRequests } from '@/data/reviews'
import { WAREHOUSE, needsOrder, suggestedQty } from '@/data/stock'
import { TODAY, addDays, clockLong, daysBetween, monthYear, nearDate, shortDate, yearsOld } from '@/lib/dates'
import { cap, count, firstName, isAre, money, plural, sum, word } from '@/lib/format'
import type { Ctx, Proposal } from './types'

/* Every figure here comes from the company's own records with plain counting, so each one can say where it came from. */

const cache = <R,>(f: (w: Workspace) => R) => { const seen = new WeakMap<Workspace, R>(); return (w: Workspace) => { let r = seen.get(w); if (r === undefined) seen.set(w, (r = f(w))); return r } }
const median = (l: number[]) => { const s = l.toSorted((a, b) => a - b); return s.length ? s[s.length >> 1] : 0 }

/* ---------- quotes ---------- */
const decidedQuotes = cache((w) => w.quotes.flatMap((q) => (q.sent && q.decided && (q.status === 'won' || q.status === 'lost') ? [{ days: daysBetween(q.sent, q.decided), won: q.status === 'won' }] : [])))
const ENOUGH = 20
export interface Chance { percent: number; label: 'Likely' | 'Even' | 'Unlikely'; why: string; short: string }

/** How often past quotes that were still open at this age went on to be won. */
export function winChance(w: Workspace, q: Quote): Chance | null {
  if (q.status !== 'sent' || !q.sent) return null
  const past = decidedQuotes(w), age = daysBetween(q.sent, TODAY)
  if (past.length < ENOUGH) return null
  /* Very old quotes have few to compare with, so the oldest age that still has enough stands in for them. */
  let at = 0, pool = past
  for (let d = 1; d <= age; d++) { const next = past.filter((p) => p.days >= d); if (next.length < ENOUGH) break; at = d; pool = next }
  const won = pool.filter((p) => p.won).length
  const percent = Math.round(((won + 1) / (pool.length + 2)) * 100)
  return {
    percent, label: percent >= 55 ? 'Likely' : percent >= 30 ? 'Even' : 'Unlikely',
    why: at ? `${won ? `${won} of ${pool.length}` : `None of ${pool.length}`} past quotes still open after ${word(at)} ${plural(at, 'day')} were won.` : `${won} of ${pool.length} past quotes were won.`,
    short: `${won ? `${won} of ${pool.length}` : `None of ${pool.length}`} past quotes this old were won.`,
  }
}

/* ---------- money coming in ---------- */
const payDays = cache((w) => w.invoices.flatMap((i) => (i.sent && i.paid ? [daysBetween(i.sent, i.paid)] : [])))
export const usualPayDays = (w: Workspace) => median(payDays(w))

/** Share of invoices this old that were paid within the next `days`. */
function paidWithin(all: number[], age: number, days: number) {
  let pool = all.filter((d) => d >= age)
  let from = age
  while (pool.length < ENOUGH && from > 0) { from--; pool = all.filter((d) => d >= from) }
  return pool.length ? pool.filter((d) => d <= from + days).length / pool.length : 0
}
export interface Forecast { weeks: { label: string; total: number }[]; total: number; owed: number; quotes: number; basis: number }

/** Money expected over the next four weeks, from how long past invoices took to be paid. */
export function forecast(w: Workspace): Forecast {
  const past = payDays(w)
  const open = w.invoices.filter((i) => !i.paid).map((i) => ({ amount: linesTotal(i.lines), age: i.sent ? daysBetween(i.sent, TODAY) : 0 }))
  const by = (days: number) => sum(open, (o) => o.amount * paidWithin(past, o.age, days))
  const at = [0, 7, 14, 21, 28].map((d) => (d ? by(d) : 0))
  const weeks = at.slice(1).map((t, i) => ({ label: i === 0 ? 'Next 7 days' : `${shortDate(addDays(TODAY, i * 7 + 1))} to ${shortDate(addDays(TODAY, (i + 1) * 7))}`, total: Math.max(0, t - at[i]) }))
  return { weeks, total: at[4], owed: sum(open, (o) => o.amount), quotes: sum(w.quotes.filter((q) => q.status === 'sent'), (q) => (linesTotal(q.lines) * (winChance(w, q)?.percent ?? 0)) / 100), basis: past.length }
}

/* ---------- one customer, one job ---------- */
export interface Summary { text: string; next: { label: string; ask: string } | null }
export function customerSummary(w: Workspace, c: Customer, /** Leaves out what the page heading already says */ besideHeading = false): Summary {
  const jobs = jobsByCustomer(w.jobs).get(c.id) ?? [], inv = invoiceByJob(w.invoices), mine = jobs.flatMap((j) => inv.get(j.id) ?? [])
  const paid = mine.filter((i) => i.paid && i.sent), owed = mine.filter(isUnpaid), late = owed.filter(isLate)
  const quote = jobs.flatMap((j) => w.quotes.find((q) => q.jobId === j.id && q.status === 'sent') ?? [])[0]
  const worn = oldestWorn(c), due = visitDueIn(c)
  const out: string[] = []
  out.push(paid.length ? `With us since ${monthYear(c.since)}, with ${count(paid.length, 'paid job')} worth ${money(sum(paid, (i) => linesTotal(i.lines)))}.` : `With us since ${monthYear(c.since)}. No paid jobs yet.`)
  if (paid.length > 1) { const usual = median(paid.map((i) => daysBetween(i.sent!, i.paid!))); out.push(`Usually pays in ${word(usual)} ${plural(usual, 'day')}.`) }
  if (late.length) out.push(`Owes ${money(sum(late, (i) => linesTotal(i.lines)))}, ${Math.max(...late.map(daysLate))} days late.`)
  else if (owed.length) out.push(`Owes ${money(sum(owed, (i) => linesTotal(i.lines)))}, not due yet.`)
  if (quote) { const chance = winChance(w, quote); out.push(`Quote ${quote.number} for ${money(linesTotal(quote.lines))} is out${chance ? `, ${chance.percent}% likely to be won` : ''}.`) }
  if (worn && !besideHeading) out.push(`The ${worn.type.toLowerCase()} is ${yearsOld(worn.installed)} years old. Most last about ${equipmentLife[worn.type].life}.`)
  if (due <= 30) out.push(due < 0 ? `A plan visit is ${-due} ${plural(-due, 'day')} overdue.` : `A plan visit is due ${nearDate(c.nextVisit!)}.`)
  const next = late.length && late.some((i) => i.lastContact !== TODAY) ? { label: 'Write a reminder', ask: `Remind ${c.name}` }
    : due <= 7 ? { label: 'Book the plan visit', ask: `Book the plan visit for ${c.name}` }
    : quote && isCold(quote, w.company) ? { label: 'Follow up the quote', ask: `Follow up ${quote.number}` }
    : worn && !quote ? { label: `Quote a new ${worn.type.toLowerCase()}`, ask: `Write a quote for ${c.name} for a new ${worn.type.toLowerCase()}` } : null
  return { text: out.join(' '), next }
}

/** What a technician should know before they set off. */
export function jobBrief(w: Workspace, job: Job): { text: string; hot?: boolean }[] {
  const c = customerMap(w.customers).get(job.customerId)
  if (!c) return []
  const out: { text: string; hot?: boolean }[] = []
  const van = job.techId ?? ''
  const need = (usualParts[job.typeId] ?? []).flatMap((id) => w.parts.find((p) => p.id === id) ?? [])
  const missing = need.filter((p) => !(p.stock[van] ?? 0)), have = need.filter((p) => p.stock[van] ?? 0)
  if (missing.length) out.push({ hot: true, text: `Not in your van: ${missing.map((p) => `${p.name.toLowerCase()} (${p.stock[WAREHOUSE] ?? 0} in the warehouse)`).join(', ')}.` })
  if (have.length) out.push({ text: `In your van: ${have.map((p) => p.name.toLowerCase()).join(', ')}.` })
  const old = c.equipment.filter(isWorn).sort((a, b) => a.installed.localeCompare(b.installed))[0]
  if (old) out.push({ text: `The ${old.type.toLowerCase()} is ${yearsOld(old.installed)} years old (${old.model}). Worth a look while you are there.` })
  const last = (jobsByCustomer(w.jobs).get(c.id) ?? []).filter((j) => j.id !== job.id && j.date && j.date < TODAY).sort((a, b) => b.date!.localeCompare(a.date!))[0]
  if (last) out.push({ text: `Last visit was ${monthYear(last.date!)}: ${last.title.toLowerCase()}.` })
  const plan = w.plans.find((p) => p.id === c.planId), off = plan?.includes.find((x) => /% off/.test(x))
  if (plan) out.push({ text: `On the ${plan.name.toLowerCase()} plan${off ? `, so they get ${off}` : ''}.` })
  return out
}

/* ---------- the day ---------- */
export interface Step { id: string; title: string; why: string; hot?: boolean; proposals: Proposal[]; /** Where to go when a person has to decide */ to?: string }

/** Holds a gap while the plan is being made, so two steps never offer the same one. */
const hold = (w: Workspace, customerId: string, s: Slot & { date: string }): Workspace => ({
  ...w, jobs: [...w.jobs, { id: `hold-${customerId}`, customerId, typeId: '', title: '', stage: 'scheduled', value: 0, techId: s.tech.id, date: s.date, start: s.start, end: s.end, created: TODAY, checklist: [], notes: [], log: [] }],
})
export const orderProposals = (w: Workspace): Extract<Proposal, { kind: 'order' }>[] => {
  const low = needsOrder(w)
  return [...new Set(low.map((p) => p.supplier))].map((supplier) => ({ kind: 'order', supplier, lines: low.filter((p) => p.supplier === supplier).map((p) => ({ partId: p.id, qty: suggestedQty(p), cost: p.cost })) }))
}
export function visitProposals(w: Workspace, full: Workspace, customers: Customer[]): Extract<Proposal, { kind: 'visit' }>[] {
  let held = full
  return customers.flatMap((c) => {
    const minutes = w.jobTypes.find((t) => t.id === (c.kind === 'house' ? 'tuneup' : 'filters'))?.minutes ?? 120
    const s = nextOpening(held, { id: '', customerId: c.id }, minutes, addDays(TODAY, 1))
    if (!s) return []
    held = hold(held, c.id, s)
    return [{ kind: 'visit' as const, customerId: c.id, techId: s.tech.id, date: s.date, start: s.start, end: s.end }]
  })
}

/** The day in order: someone waiting first, then money already earned, then money at risk, then upkeep. */
export function planToday({ w, full, can }: Ctx): Step[] {
  const by = customerMap(w.customers), jobs = jobMap(w.jobs), steps: Step[] = []
  const nameOf = (i: { jobId: string }) => by.get(jobs.get(i.jobId)?.customerId ?? '')?.name ?? 'Customer'
  const total = (l: (Invoice | Quote)[]) => money(sum(l, (x) => linesTotal(x.lines)))
  let diary = full
  for (const job of waitingCalls(w.jobs)) {
    const name = by.get(job.customerId)?.name ?? 'Customer', s = nextOpening(diary, job, w.jobTypes.find((t) => t.id === job.typeId)?.minutes ?? 120)
    if (s) diary = hold(diary, job.customerId, s)
    steps.push({ id: `call-${job.id}`, hot: true, title: s ? `Send ${firstName(s.tech.name)} to ${name}` : `Find someone for ${name}`, why: `${job.title}${job.calledAt ? `, called at ${job.calledAt}` : ''}. ${s ? `${firstName(s.tech.name)} is ${s.minutesAway} min away, free ${nearDate(s.date)} at ${clockLong(s.start)}.` : 'Nobody has a gap in the next two weeks.'}`, proposals: s ? [{ kind: 'assign', jobId: job.id, techId: s.tech.id, date: s.date, start: s.start, end: s.end }] : [], to: '/schedule' })
  }
  const ready = w.invoices.filter((i) => !i.sent && !i.paid)
  if (ready.length) steps.push({ id: 'send', title: ready.length === 1 ? `Send the invoice for ${nameOf(ready[0])}` : `Send ${count(ready.length, 'invoice')}`, why: `${ready.length === 1 ? 'The work is' : 'The jobs are'} done. ${total(ready)} is ready to bill.`, proposals: ready.map((i) => ({ kind: 'sendInvoice', number: i.number })), to: '/invoices' })
  const late = w.invoices.filter((i) => isLate(i) && i.lastContact !== TODAY).sort((a, b) => daysLate(b) - daysLate(a))
  if (late.length) steps.push({ id: 'remind', title: late.length === 1 ? `Remind ${nameOf(late[0])}` : `Remind ${count(late.length, 'customer')}`, why: `${total(late)} is late. ${nameOf(late[0])} is ${daysLate(late[0])} ${plural(daysLate(late[0]), 'day')} over.`, proposals: late.map((i) => ({ kind: 'remind', number: i.number })), to: '/invoices' })
  const cold = w.quotes.filter((q) => isCold(q, w.company)).map((q) => ({ q, chance: winChance(w, q) })).sort((a, b) => (b.chance?.percent ?? 0) * linesTotal(b.q.lines) - (a.chance?.percent ?? 0) * linesTotal(a.q.lines))
  if (cold.length) { const top = cold[0]; steps.push({ id: 'cold', title: cold.length === 1 ? `Follow up ${nameOf(top.q)}` : `Follow up ${count(cold.length, 'quote')}`, why: `Worth ${total(cold.map((x) => x.q))}. ${top.chance?.short ?? `Start with ${nameOf(top.q)}.`}`, proposals: cold.map((x) => ({ kind: 'followUp', number: x.q.number })), to: '/quotes' }) }
  const asks = can('approve') ? waitingRequests(w) : []
  if (asks.length) steps.push({ id: 'approve', title: `Decide ${count(asks.length, 'request')}`, why: `${asks[0].review.by} is waiting for an answer. ${money(sum(asks, (a) => a.total))} in all.`, proposals: [], to: '/approvals' })
  const visits = w.customers.filter(isServiceDue).sort((a, b) => a.nextVisit!.localeCompare(b.nextVisit!))
  if (visits.length) { const over = visits.filter((c) => visitDueIn(c) < 0).length; steps.push({ id: 'visits', title: `Book ${count(visits.length, 'plan visit')}`, why: over ? `${cap(word(over))} ${isAre(over)} overdue. There is room this week or next.` : 'All due within a week.', proposals: visitProposals(w, diary, visits), to: '/plans' }) }
  const orders = can('stock') ? orderProposals(full) : []
  if (orders.length) { const n = sum(orders, (o) => o.lines.length); steps.push({ id: 'order', title: `Order ${count(n, 'low part')}`, why: `Nothing is on the way. ${money(sum(orders, (o) => sum(o.lines, (l) => l.qty * l.cost)))} from ${orders.map((o) => o.supplier).join(' and ')}.`, proposals: orders, to: '/stock' }) }
  return steps
}
