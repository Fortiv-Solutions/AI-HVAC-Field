import type { Customer, Line, Review, Workspace } from './types'
import { customerMap, jobMap, linesTotal } from './select'
import { orderTotal } from './stock'

export interface Request { kind: 'quote' | 'order'; id: string; name: string; title: string; total: number; lines: Line[]; review: Review; customer?: Customer; waiting: boolean }

/** Every request for approval, newest first, whether it waits or has an answer. */
export function requests(w: Workspace): Request[] {
  const jobs = jobMap(w.jobs), customers = customerMap(w.customers)
  const quotes = w.quotes.flatMap((q): Request[] => {
    const job = jobs.get(q.jobId), customer = job && customers.get(job.customerId)
    return q.review && job && customer ? [{ kind: 'quote', id: q.number, name: customer.name, title: job.title, total: linesTotal(q.lines), lines: q.lines, review: q.review, customer, waiting: q.status === 'review' }] : []
  })
  const orders = w.orders.flatMap((o): Request[] => o.review ? [{
    kind: 'order', id: o.number, name: o.supplier, title: 'Parts order', total: orderTotal(o), review: o.review, waiting: o.status === 'review',
    lines: o.lines.map((l) => ({ id: l.partId, label: w.parts.find((p) => p.id === l.partId)?.name ?? 'Part', detail: `${l.qty} at $${l.cost}`, amount: l.qty * l.cost })),
  }] : [])
  return [...quotes, ...orders].filter((r) => r.waiting || r.review.decision).sort((a, b) => (b.review.decidedAt ?? b.review.at).localeCompare(a.review.decidedAt ?? a.review.at))
}
export const waitingRequests = (w: Workspace) => requests(w).filter((r) => r.waiting)
