import type { Category, Workspace } from './types'
import { customerMap, daysLate, isUnpaid, isWorn, jobMap, linesTotal, unpaidTotal } from './select'
import { inBranch } from './scope'
import { TODAY, addMonths, daysBetween, monthOf, monthShort, yearsOld } from '@/lib/dates'
import { sum } from '@/lib/format'

export interface Month { id: string; label: string; total: number; jobs: number }

/** Money received, grouped by the month it arrived. The current month is still running. */
export function buildReport(w: Workspace, months: number, only: string | null) {
  const jobs = jobMap(w.jobs)
  const types = new Map(w.jobTypes.map((t) => [t.id, t]))
  const first = `${TODAY.slice(0, 7)}-01`
  const ids = Array.from({ length: months }, (_, i) => monthOf(addMonths(first, i - months + 1)))
  const inRange = (iso: string | null | undefined) => !!iso && (only ? monthOf(iso) === only : ids.includes(monthOf(iso)))

  const byMonth = new Map<string, Month>(ids.map((id) => [id, { id, label: monthShort(id), total: 0, jobs: 0 }]))
  const before = new Map<string, number>()
  const cats = new Map<Category, number>([['Repairs', 0], ['Maintenance', 0], ['Installs', 0], ['Inspections', 0]])
  const techs = new Map(w.technicians.map((t) => [t.id, { tech: t, jobs: 0, total: 0, minutes: 0 }]))
  let total = 0, paidDays = 0, paidCount = 0
  for (const inv of w.invoices) {
    if (!inv.paid) continue
    const amount = linesTotal(inv.lines)
    const m = monthOf(inv.paid)
    const row = byMonth.get(m)
    if (row) { row.total += amount; row.jobs++ } else before.set(m, (before.get(m) ?? 0) + amount)
    if (!inRange(inv.paid)) continue
    total += amount
    paidDays += daysBetween(inv.sent!, inv.paid)
    paidCount++
    const job = jobs.get(inv.jobId)
    if (!job) continue
    const cat = types.get(job.typeId)?.category ?? 'Repairs'
    cats.set(cat, cats.get(cat)! + amount)
    const t = job.techId ? techs.get(job.techId) : undefined
    if (t) { t.jobs++; t.total += amount; t.minutes += (job.end ?? 0) - (job.start ?? 0) }
  }
  const decided = w.quotes.filter((q) => (q.status === 'won' || q.status === 'lost') && inRange(q.decided))
  const won = decided.filter((q) => q.status === 'won')
  const customers = customerMap(w.customers)
  const asked = new Set(w.jobs.filter((j) => (j.stage === 'lead' || j.stage === 'quoted') && j.title.startsWith('New ')).map((j) => j.customerId))
  const aging = [...customers.values()].filter((c) => !asked.has(c.id)).flatMap((c) => c.equipment.filter(isWorn).map((e) => ({ customer: c, equipment: e, age: yearsOld(e.installed) }))).sort((a, b) => b.age - a.age)

  const lastFull = monthOf(addMonths(first, -1)), prior = monthOf(addMonths(first, -2))
  const totalOf = (m: string) => byMonth.get(m)?.total ?? before.get(m) ?? 0
  return {
    months: [...byMonth.values()], total, jobs: paidCount,
    daysToPay: paidCount ? Math.round(paidDays / paidCount) : 0,
    winRate: decided.length ? Math.round((won.length / decided.length) * 100) : null, decided: decided.length,
    wonValue: sum(won, (q) => linesTotal(q.lines)),
    cats: [...cats].map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value),
    techs: [...techs.values()].sort((a, b) => b.total - a.total),
    aging, last: { id: lastFull, total: totalOf(lastFull) }, prior: { id: prior, total: totalOf(prior) },
  }
}

/** What customers owe today, by how far past due it is. */
export function moneyOwed(w: Workspace) {
  const bands = [
    { label: 'Not due yet', from: 0, to: 0 }, { label: '1 to 7 days', from: 1, to: 7 }, { label: '8 to 30 days', from: 8, to: 30 }, { label: 'Over 30 days', from: 31, to: Infinity },
  ]
  const open = w.invoices.filter(isUnpaid)
  return bands.map((b) => { const list = open.filter((i) => { const d = daysLate(i); return d >= b.from && d <= b.to }); return { label: b.label, count: list.length, total: sum(list, (i) => linesTotal(i.lines)) } })
}

export const branchTable = (w: Workspace, months: number, only: string | null) =>
  w.branches.map((branch) => { const part = inBranch(w, branch.id); return { branch, customers: part.customers.length, unpaid: unpaidTotal(part), received: buildReport(part, months, only).total } }).sort((a, b) => b.received - a.received)
