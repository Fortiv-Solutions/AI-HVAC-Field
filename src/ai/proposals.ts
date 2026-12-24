import { act } from '@/app/ui-state'
import { needsApproval } from '@/data/access'
import { bookJob, bookVisit, createCustomer, createJob, followUpQuote, payInvoice, remindInvoice, saveOrder, saveQuote, sendInvoices } from '@/data/actions'
import { conflictFor, customerMap, daysLate, daysQuiet, isUnpaid, linesTotal } from '@/data/select'
import { getWorkspace, usePrefs } from '@/data/store'
import type { Workspace } from '@/data/types'
import { TODAY, clockLong, nearDate, shortDate } from '@/lib/dates'
import { cap, firstName, plural, sum } from '@/lib/format'
import type { Proposal, When } from './types'

export interface View { title: string; detail: string; amount?: number; /** The button, and what it says afterwards */ action: string; done: string; /** Goes to someone outside, so it needs a connection */ sends?: boolean; /** Why it can no longer be done */ closed?: string; warn?: string; to?: string }

const slotText = (w: Workspace, p: When) => `${firstName(w.technicians.find((t) => t.id === p.techId)?.name ?? 'Nobody')}, ${nearDate(p.date)} at ${clockLong(p.start)}`
const GONE = 'This record no longer exists'

/** Reads a proposal against the records as they are now, so a card never offers something already done. */
export function look(w: Workspace, p: Proposal): View {
  const by = customerMap(w.customers)
  const owner = (jobId: string) => { const j = w.jobs.find((x) => x.id === jobId); return { job: j, name: by.get(j?.customerId ?? '')?.name ?? 'Customer' } }
  const clash = (x: When, ignore?: string) => { const j = conflictFor(w.jobs, x.techId, x.date, x.start, x.end, ignore); return j ? `Overlaps with ${owner(j.id).name}` : undefined }
  switch (p.kind) {
    case 'assign': {
      const { job, name } = owner(p.jobId)
      const booked = job && job.techId === p.techId && job.date === p.date && job.start === p.start
      const held = w.quotes.some((q) => q.jobId === p.jobId && q.status === 'review')
      return { title: `Book ${name}`, detail: `${job?.title ?? 'Job'}. ${slotText(w, p)}`, action: 'Book', done: `${name} booked`, to: `/schedule?${p.date === TODAY ? '' : `date=${p.date}&`}job=${p.jobId}`, warn: clash(p, p.jobId),
        closed: !job ? GONE : booked ? 'Already booked' : held ? 'The quote is waiting for approval' : ['onsite', 'toinvoice', 'invoiced', 'paid', 'lost'].includes(job.stage) ? 'This job has moved on' : undefined }
    }
    case 'visit': {
      const c = by.get(p.customerId)
      return { title: `Book a plan visit for ${c?.name ?? 'Customer'}`, detail: cap(slotText(w, p)), action: 'Book', done: `Plan visit booked for ${c?.name}`, to: `/customers/${p.customerId}`, warn: clash(p), closed: !c ? GONE : !c.planId ? 'Not on a plan' : c.nextVisit && c.nextVisit > p.date && w.jobs.some((j) => j.customerId === c.id && j.title === 'Plan visit' && j.stage === 'scheduled') ? 'Already booked' : undefined }
    }
    case 'remind': {
      const i = w.invoices.find((x) => x.number === p.number), { job, name } = owner(i?.jobId ?? ''), d = i ? daysLate(i) : 0
      return { title: `Remind ${name}`, detail: `Invoice ${p.number}, ${job?.title.toLowerCase() ?? ''}. ${d ? `${d} ${plural(d, 'day')} late` : i?.due ? `Due ${shortDate(i.due)}` : ''}`, amount: i && linesTotal(i.lines), action: 'Send reminder', done: 'Reminder sent', sends: true, to: `/invoices/${p.number}`, closed: !i ? GONE : i.paid ? 'Already paid' : !isUnpaid(i) ? 'Not sent yet' : i.lastContact === TODAY ? 'Already contacted today' : undefined }
    }
    case 'followUp': {
      const q = w.quotes.find((x) => x.number === p.number), { job, name } = owner(q?.jobId ?? ''), d = q ? daysQuiet(q) : 0
      return { title: `Follow up ${name}`, detail: `Quote ${p.number}, ${job?.title.toLowerCase() ?? ''}. ${d ? `${d} ${plural(d, 'day')} quiet` : ''}`, amount: q && linesTotal(q.lines), action: 'Send follow-up', done: 'Follow-up sent', sends: true, to: `/quotes/${p.number}`, closed: !q ? GONE : q.status !== 'sent' ? 'No longer waiting for an answer' : q.lastContact === TODAY ? 'Already contacted today' : undefined }
    }
    case 'sendInvoice': {
      const i = w.invoices.find((x) => x.number === p.number), { job, name } = owner(i?.jobId ?? '')
      return { title: `Invoice ${name}`, detail: `Invoice ${p.number}, ${job?.title.toLowerCase() ?? ''}`, amount: i && linesTotal(i.lines), action: 'Send invoice', done: 'Invoice sent', sends: true, to: `/invoices/${p.number}`, closed: !i ? GONE : i.sent ? 'Already sent' : undefined }
    }
    case 'markPaid': {
      const i = w.invoices.find((x) => x.number === p.number), { name } = owner(i?.jobId ?? '')
      return { title: `Mark invoice ${p.number} paid`, detail: name, amount: i && linesTotal(i.lines), action: 'Mark paid', done: `Invoice ${p.number} paid`, to: `/invoices/${p.number}`, closed: !i ? GONE : i.paid ? 'Already paid' : !i.sent ? 'Not sent yet' : undefined }
    }
    case 'order': {
      const total = sum(p.lines, (l) => l.qty * l.cost), held = needsApproval('order', total)
      return { title: `Order from ${p.supplier}`, detail: p.lines.map((l) => `${l.qty} × ${w.parts.find((x) => x.id === l.partId)?.name ?? 'Part'}`).join(', '), amount: total, action: held ? 'Send for approval' : 'Place order', done: held ? 'Order sent for approval' : 'Order placed', to: '/stock/orders' }
    }
    case 'job': {
      const d = p.draft, name = by.get(d.customerId ?? '')?.name ?? d.newName, type = w.jobTypes.find((t) => t.id === d.typeId)
      return { title: `Add a job for ${name}`, detail: `${type?.name ?? 'Job'}${d.urgent ? ', needs someone today' : ''}. ${d.booking ? slotText(w, d.booking) : 'No time yet'}`, amount: d.value ?? type?.price, action: d.booking ? 'Book job' : 'Add job', done: d.booking ? 'Job booked' : 'Job added to new leads', to: '/pipeline', warn: d.booking ? clash(d.booking) : undefined, closed: d.customerId && !by.has(d.customerId) ? GONE : !name ? 'It needs a customer' : undefined }
    }
    case 'quote': {
      const c = by.get(p.customerId)
      return { title: `Draft a quote for ${c?.name ?? 'Customer'}`, detail: `${p.title}. ${p.lines.map((l) => l.label.toLowerCase()).join(', ')}`, amount: linesTotal(p.lines), action: 'Save draft', done: `Quote drafted for ${c?.name}`, to: '/quotes', closed: !c ? GONE : undefined }
    }
  }
}

function apply(p: Proposal) {
  switch (p.kind) {
    case 'assign': bookJob(p.jobId, p.techId, p.date, p.start, p.end); break
    case 'visit': bookVisit(p.customerId, p.techId, p.date, p.start, p.end); break
    case 'remind': remindInvoice(p.number, p.message); break
    case 'followUp': followUpQuote(p.number, p.message); break
    case 'sendInvoice': sendInvoices([p.number]); break
    case 'markPaid': payInvoice(p.number); break
    case 'order': saveOrder({ supplier: p.supplier, lines: p.lines, note: p.note }); break
    case 'job': {
      const d = p.draft, w = getWorkspace(), type = w.jobTypes.find((t) => t.id === d.typeId) ?? w.jobTypes[0], branch = usePrefs.getState().branch
      const customerId = d.customerId ?? createCustomer({ name: d.newName, branchId: w.branches.some((b) => b.id === branch) ? branch : w.branches[0].id, kind: 'house', phone: d.phone, email: '', address: d.address, access: '', planId: null })
      createJob({ customerId, typeId: type.id, title: type.name, value: d.value ?? type.price, urgent: d.urgent, note: d.note, booking: d.booking }); break
    }
    case 'quote': saveQuote(p.jobId ?? createJob({ customerId: p.customerId, typeId: p.typeId, title: p.title, value: linesTotal(p.lines), urgent: false, note: '', booking: null }), p.lines, false)
  }
}

/** Runs what a person approved as one step, with one record and one Undo. Returns why nothing happened, if nothing did. */
export function approve(list: Proposal[], onUndo?: () => void): string | null {
  const w = getWorkspace(), ready = list.map((p) => ({ p, v: look(w, p) })).filter((x) => !x.v.closed)
  if (!ready.length) return 'Nothing left to do here.'
  if (ready.some((x) => x.v.sends) && typeof navigator !== 'undefined' && navigator.onLine === false) return 'You are offline, so nothing was sent.'
  const one = ready.length === 1 ? ready[0].v : null, same = new Set(ready.map((x) => x.p.kind)).size === 1
  const what = { remind: 'reminders sent', followUp: 'follow-ups sent', sendInvoice: 'invoices sent', markPaid: 'invoices paid', order: 'orders placed', assign: 'jobs booked', visit: 'plan visits booked', job: 'jobs added', quote: 'quotes drafted' }
  const label = same && !(ready[0].p.kind === 'order' && ready.some((x) => x.v.action === 'Send for approval')) ? what[ready[0].p.kind] : 'steps done'
  act(one ? one.done : `${ready.length} ${label}`, () => ready.forEach((x) => apply(x.p)), one ? one.title : ready.map((x) => x.v.title).slice(0, 3).join(', '), undefined, onUndo)
  return null
}
