import type { Company, Customer, Invoice, Job, Quote, Stage, Technician, Workspace } from './types'
import { equipmentLife, neighbourhood } from './config'
import { NOW_MIN, TODAY, addDays, daysBetween, weekday, yearsOld } from '@/lib/dates'
import { sum } from '@/lib/format'

export const STAGES: { id: Stage; label: string }[] = [
  { id: 'lead', label: 'New lead' }, { id: 'quoted', label: 'Quoted' }, { id: 'scheduled', label: 'Scheduled' },
  { id: 'onsite', label: 'On site' }, { id: 'toinvoice', label: 'To invoice' }, { id: 'invoiced', label: 'Invoiced' },
]
export const stageLabel = (s: Stage) => STAGES.find((x) => x.id === s)?.label ?? (s === 'paid' ? 'Paid' : 'Lost')

/* Indexes are rebuilt only when their source array changes identity. */
function memo<A extends object, R>(f: (a: A) => R) {
  const cache = new WeakMap<A, R>()
  return (a: A) => {
    let r = cache.get(a)
    if (r === undefined) cache.set(a, (r = f(a)))
    return r
  }
}
export const customerMap = memo((a: Customer[]) => new Map(a.map((x) => [x.id, x])))
export const jobMap = memo((a: Job[]) => new Map(a.map((x) => [x.id, x])))
export const techMap = memo((a: Technician[]) => new Map(a.map((x) => [x.id, x])))
export const quoteByJob = memo((a: Quote[]) => new Map(a.map((x) => [x.jobId, x])))
export const invoiceByJob = memo((a: Invoice[]) => new Map(a.map((x) => [x.jobId, x])))
export const jobsByCustomer = memo((a: Job[]) => {
  const m = new Map<string, Job[]>()
  for (const j of a) { const l = m.get(j.customerId); if (l) l.push(j); else m.set(j.customerId, [j]) }
  return m
})
export const pipelineJobs = memo((a: Job[]) => a.filter((j) => j.stage !== 'paid' && j.stage !== 'lost'))

export const linesTotal = (l: { amount: number }[]) => sum(l, (x) => x.amount)

export const isUnpaid = (i: Invoice) => i.sent !== null && i.paid === null
export const daysLate = (i: Invoice) => (isUnpaid(i) && i.due ? Math.max(0, daysBetween(i.due, TODAY)) : 0)
export const isLate = (i: Invoice) => daysLate(i) > 0
export const daysQuiet = (q: Quote) => (q.status === 'sent' ? daysBetween(q.lastContact ?? q.sent ?? TODAY, TODAY) : 0)
export const isCold = (q: Quote, co: Company) => q.status === 'sent' && daysQuiet(q) >= co.coldDays
export const isOpenQuote = (q: Quote) => q.status === 'sent' || q.status === 'draft'

export const visitDueIn = (c: Customer) => (c.planId && c.nextVisit ? daysBetween(TODAY, c.nextVisit) : Infinity)
export const isServiceDue = (c: Customer) => visitDueIn(c) <= 7

export interface ChaseItem {
  kind: 'invoice' | 'quote'
  id: string
  job: Job
  customer: Customer
  amount: number
  status: string
}

export function toChase(w: Workspace): ChaseItem[] {
  const jobs = jobMap(w.jobs)
  const customers = customerMap(w.customers)
  const late = w.invoices.filter((i) => isLate(i) && i.lastContact !== TODAY).sort((a, b) => daysLate(b) - daysLate(a))
  const cold = w.quotes.filter((q) => isCold(q, w.company))
  return [
    ...late.map((i): ChaseItem => {
      const job = jobs.get(i.jobId)!
      return { kind: 'invoice', id: i.number, job, customer: customers.get(job.customerId)!, amount: linesTotal(i.lines), status: `${daysLate(i)} ${daysLate(i) === 1 ? 'day' : 'days'} late` }
    }),
    ...cold.map((q): ChaseItem => {
      const job = jobs.get(q.jobId)!
      return { kind: 'quote', id: q.number, job, customer: customers.get(job.customerId)!, amount: linesTotal(q.lines), status: `${daysQuiet(q)} days quiet` }
    }),
  ]
}

export const unpaidTotal = (w: Workspace) => sum(w.invoices.filter(isUnpaid), (i) => linesTotal(i.lines))
export const lateTotal = (w: Workspace) => sum(w.invoices.filter(isLate), (i) => linesTotal(i.lines))

export const jobsOn = (jobs: Job[], date: string) => jobs.filter((j) => j.date === date && j.techId && j.start !== null && j.stage !== 'lost')

/** Where a building sits on the map, or null when it is outside the neighbourhood. */
const lots = new Map<string, [number, number]>()
neighbourhood.forEach((row, y) => row.forEach((name, x) => { if (name) lots.set(name, [x, y]) }))
export const lotOf = (name: string) => lots.get(name) ?? null

/** Drive time from map distance, with a stable fallback for buildings off the map. */
export function driveMinutes(a: Customer | undefined, b: Customer | undefined) {
  const p = a && lotOf(a.name)
  const q = b && lotOf(b.name)
  if (!p || !q) return 14
  return Math.max(3, Math.round(Math.hypot(p[0] - q[0], p[1] - q[1]) * 2.7))
}

export interface Slot { tech: Technician; start: number; end: number; minutesAway: number }
export const DAY_START = 7 * 60
export const DAY_END = 17 * 60

/** Every gap long enough for the job on one day, soonest first, then nearest. */
export function openSlots(w: Workspace, job: Pick<Job, 'id' | 'customerId'>, minutes: number, date = TODAY): Slot[] {
  const customers = customerMap(w.customers)
  const here = customers.get(job.customerId)
  const from = date === TODAY ? NOW_MIN : 8 * 60
  const out: Slot[] = []
  for (const tech of w.technicians) {
    if (!tech.active) continue
    const day = jobsOn(w.jobs, date).filter((j) => j.techId === tech.id && j.id !== job.id).sort((a, b) => a.start! - b.start!)
    let at = from
    let last: Job | undefined = day.find((j) => j.end! <= from)
    for (const j of [...day, null]) {
      const until = j ? j.start! : DAY_END
      if (until - at >= minutes) {
        const start = Math.ceil(at / 15) * 15
        out.push({ tech, start, end: start + minutes, minutesAway: driveMinutes(last && customers.get(last.customerId), here) })
        break
      }
      if (j) { at = Math.max(at, j.end!); last = j }
    }
  }
  return out.sort((a, b) => a.start - b.start || a.minutesAway - b.minutesAway)
}

/** The first day with a gap for the job, and the best gap on it. */
export function nextOpening(w: Workspace, job: Pick<Job, 'id' | 'customerId'>, minutes: number, from = TODAY, days = 14): (Slot & { date: string }) | null {
  for (let d = 0; d < days; d++) {
    const date = addDays(from, d)
    if (weekday(date) === 0) continue
    const s = openSlots(w, job, minutes, date)[0]
    if (s) return { ...s, date }
  }
  return null
}

/** One technician's first gap on a day, at or after a time. */
export function gapFor(w: Workspace, techId: string, date: string, minutes: number, after = 8 * 60, ignore?: string): { start: number; end: number } | null {
  let at = date === TODAY ? Math.max(after, NOW_MIN) : after
  for (const j of [...jobsOn(w.jobs, date).filter((x) => x.techId === techId && x.id !== ignore).sort((a, b) => a.start! - b.start!), null]) {
    const start = Math.ceil(at / 15) * 15
    if (start + minutes <= (j ? j.start! : DAY_END)) return { start, end: start + minutes }
    if (j) at = Math.max(at, j.end!)
  }
  return null
}

export function conflictFor(jobs: Job[], techId: string, date: string, start: number, end: number, ignore?: string) {
  return jobsOn(jobs, date).find((j) => j.techId === techId && j.id !== ignore && j.start! < end && start < j.end!) ?? null
}

/** Waiting for someone: urgent calls that nobody has been sent to. */
export const waitingCalls = (jobs: Job[]) => pipelineJobs(jobs).filter((j) => j.stage === 'lead' && j.urgent)

/** Everything the schedule still has to place: urgent calls and accepted work without a booking. */
export const needsBooking = (jobs: Job[]) => pipelineJobs(jobs).filter((j) => (j.stage === 'lead' && j.urgent) || (j.stage === 'scheduled' && !j.techId))

export type TechStatus = { text: string; late: boolean; job: Job | null; state: 'onsite' | 'enroute' | 'next' | 'free' }
export function techStatus(w: Workspace, techId: string, clock: (m: number) => string): TechStatus {
  const customers = customerMap(w.customers)
  const day = jobsOn(w.jobs, TODAY).filter((j) => j.techId === techId).sort((a, b) => a.start! - b.start!)
  const name = (j: Job) => customers.get(j.customerId)?.name ?? 'Customer'
  const on = day.find((j) => j.stage === 'onsite')
  if (on) return { text: `${name(on)} until ${clock(on.end!)}`, late: false, job: on, state: 'onsite' }
  const next = day.find((j) => j.stage === 'scheduled')
  if (next?.lateBy) return { text: `${next.lateBy} min late to ${name(next)}`, late: true, job: next, state: 'enroute' }
  if (next?.enRoute) return { text: `On the way to ${name(next)}`, late: false, job: next, state: 'enroute' }
  if (next) return { text: `${name(next)} at ${clock(next.start!)}`, late: false, job: next, state: 'next' }
  return { text: 'Free for the day', late: false, job: null, state: 'free' }
}

export type Heat = 'idle' | 'outline' | 'lit' | 'glow' | 'warm' | 'ember'
/** One building, one state. The most urgent record wins. */
export function customerHeat(w: Workspace, customerId: string): Heat {
  const jobs = jobsByCustomer(w.jobs).get(customerId) ?? []
  const inv = invoiceByJob(w.invoices)
  let heat: Heat = 'idle'
  const rank: Record<Heat, number> = { idle: 0, lit: 1, outline: 2, warm: 3, ember: 4, glow: 5 }
  const up = (h: Heat) => { if (rank[h] > rank[heat]) heat = h }
  for (const j of jobs) {
    if (j.stage === 'onsite') up('glow')
    else if (j.stage === 'toinvoice') up('warm')
    else if (j.stage === 'invoiced') { const i = inv.get(j.id); up(i && isLate(i) ? 'ember' : 'warm') }
    else if (j.stage === 'scheduled') up('lit')
    else if (j.stage === 'lead' && j.urgent) up('outline')
  }
  return heat
}

export const isWorn = (e: Customer['equipment'][number]) => yearsOld(e.installed) >= equipmentLife[e.type].life
export const oldestWorn = (c: Customer) =>
  c.equipment.filter(isWorn).sort((a, b) => yearsOld(b.installed) - yearsOld(a.installed))[0] ?? null

export type CustomerGroup = 'late' | 'due' | 'rest'
export function groupCustomers(w: Workspace) {
  const jobs = jobMap(w.jobs)
  const lateBy = new Map<string, { days: number; amount: number }>()
  for (const i of w.invoices) if (isLate(i)) {
    const id = jobs.get(i.jobId)!.customerId
    const cur = lateBy.get(id)
    lateBy.set(id, { days: Math.max(daysLate(i), cur?.days ?? 0), amount: linesTotal(i.lines) + (cur?.amount ?? 0) })
  }
  const late: Customer[] = [], due: Customer[] = [], rest: Customer[] = []
  for (const c of w.customers) (lateBy.has(c.id) ? late : isServiceDue(c) ? due : rest).push(c)
  late.sort((a, b) => lateBy.get(b.id)!.days - lateBy.get(a.id)!.days)
  due.sort((a, b) => a.nextVisit!.localeCompare(b.nextVisit!))
  rest.sort((a, b) => a.name.localeCompare(b.name))
  return { late, due, rest, lateBy }
}

export const recentlyFinished = (j: Job, days = 7) => j.date !== null && j.date >= addDays(TODAY, -days)
