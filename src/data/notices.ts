import type { Workspace } from './types'
import { customerMap, daysLate, isLate, isServiceDue, jobMap, linesTotal, pipelineJobs, visitDueIn, waitingCalls } from './select'
import { waitingRequests } from './reviews'
import { needsOrder } from './stock'
import { cap, count, money, plural } from '@/lib/format'

export interface Notice { id: string; title: string; body: string; to: string; hot?: boolean }

/** Everything that wants attention right now. The id carries the state, so a change makes it new again. */
export function notices(scope: Workspace, full: Workspace, me: { name: string; approves: boolean; stock: boolean }): Notice[] {
  const by = customerMap(scope.customers), jobs = jobMap(scope.jobs)
  const name = (id: string) => by.get(id)?.name ?? 'Customer'
  const out: Notice[] = []
  for (const j of waitingCalls(scope.jobs)) out.push({ id: `call-${j.id}`, hot: true, title: `${name(j.customerId)} is waiting for someone`, body: `${j.title}${j.calledAt ? `, called at ${j.calledAt}` : ''}`, to: `/schedule?job=${j.id}` })
  for (const j of pipelineJobs(scope.jobs)) if (j.lateBy) out.push({ id: `late-${j.id}-${j.lateBy}`, hot: true, title: `${full.technicians.find((t) => t.id === j.techId)?.name ?? 'Technician'} is ${j.lateBy} min late`, body: `${name(j.customerId)}, ${j.title.toLowerCase()}`, to: `/schedule?job=${j.id}` })
  if (me.approves) for (const r of waitingRequests(scope)) out.push({ id: `ask-${r.id}-${r.total}`, title: `${r.review.by} asks for approval`, body: `${r.name}, ${money(r.total)}`, to: `/approvals/${r.id}` })
  const back = [...scope.quotes.map((q) => ({ id: q.number, r: q.review, to: `/quotes/${q.number}` })), ...full.orders.map((o) => ({ id: o.number, r: o.review, to: '/stock/orders' }))]
  for (const x of back) if (x.r?.decision && x.r.by === me.name && x.r.decidedBy !== me.name) out.push({ id: `${x.r.decision}-${x.id}`, title: `${x.id} was ${x.r.decision === 'approved' ? 'approved' : 'sent back'}`, body: x.r.reason ?? `By ${x.r.decidedBy}`, to: x.to })
  for (const i of scope.invoices.filter(isLate).sort((a, b) => daysLate(b) - daysLate(a)).slice(0, 5)) { const d = daysLate(i); out.push({ id: `inv-${i.number}-${d}`, title: `Invoice ${i.number} is ${d} ${plural(d, 'day')} late`, body: `${name(jobs.get(i.jobId)?.customerId ?? '')}, ${money(linesTotal(i.lines))}`, to: `/invoices/${i.number}` }) }
  const overdue = scope.customers.filter((c) => isServiceDue(c) && visitDueIn(c) < 0)
  if (overdue.length) out.push({ id: `visits-${overdue.map((c) => c.id).join()}`, title: `${cap(count(overdue.length, 'plan visit'))} ${overdue.length === 1 ? 'is' : 'are'} overdue`, body: overdue.slice(0, 2).map((c) => c.name).join(', '), to: '/plans' })
  const low = needsOrder(full)
  if (me.stock && low.length) out.push({ id: `low-${low.map((p) => p.id).join()}`, title: `${cap(count(low.length, 'part'))} running low`, body: low.slice(0, 2).map((p) => p.name).join(', '), to: '/stock' })
  return out
}
