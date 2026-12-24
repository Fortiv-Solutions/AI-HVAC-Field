import type { Branch, Customer, Equipment, Invoice, Job, Line, Order, OrderLine, Part, Person, Quote, Role, Rules, Stage, Technician, Workspace } from './types'
import { can, currentPerson, needsApproval } from './access'
import { audited } from './audit'
import { splitLines } from './seed'
import { getWorkspace, setWorkspace } from './store'
import { linesTotal } from './select'
import { WAREHOUSE, orderTotal } from './stock'
import { NOW_MIN, TODAY, addDays, addMonths, clock } from '@/lib/dates'
import { uid } from '@/lib/format'

const patch = <T extends object>(list: T[], match: (x: T) => boolean, f: (x: T) => T) => list.map((x) => (match(x) ? f(x) : x))
const logged = (j: Job, text: string, body?: string): Job => ({ ...j, log: [...j.log, { id: uid('g'), at: TODAY, text, ...(body ? { body } : {}) }] })
const mapJob = (w: Workspace, id: string, f: (j: Job) => Job): Workspace => ({ ...w, jobs: patch(w.jobs, (j) => j.id === id, f) })
const mapQuote = (w: Workspace, n: string, f: (q: Quote) => Quote): Workspace => ({ ...w, quotes: patch(w.quotes, (q) => q.number === n, f) })
const mapInvoice = (w: Workspace, n: string, f: (i: Invoice) => Invoice): Workspace => ({ ...w, invoices: patch(w.invoices, (i) => i.number === n, f) })

const nextInvoiceNo = (w: Workspace) => String(Math.max(...w.invoices.map((i) => Number(i.number))) + 1)
const nextQuoteNo = (w: Workspace) => `Q-${Math.max(400, ...w.quotes.map((q) => Number(q.number.slice(2)))) + 1}`

export const findJob = (w: Workspace, id: string) => w.jobs.find((j) => j.id === id)

const decided = (r: Quote['review'] & object, decision: 'approved' | 'returned', reason?: string) => ({ ...r, decision, reason, decidedBy: currentPerson().name, decidedAt: TODAY })

/** Sending counts as a yes when an approver does it. Otherwise the total no longer needed one. */
const settled = (r: Quote['review']) => (!r || r.decision === 'approved' ? r : can('approve') ? decided(r, 'approved') : undefined)

/** Whether a job may move to a stage now, or needs a yes on its quote first. */
export function stageGate(w: Workspace, id: string, stage: Stage): 'ok' | 'review' | 'blocked' {
  const quote = w.quotes.find((q) => q.jobId === id)
  if (quote?.status === 'review' && !can('approve') && stage !== 'lead' && stage !== 'lost') return 'blocked'
  const total = quote ? linesTotal(quote.lines) : findJob(w, id)?.value ?? 0
  return stage === 'quoted' && quote?.review?.decision !== 'approved' && needsApproval('quote', total) ? 'review' : 'ok'
}

/* ---------- pure transitions, exported for tests ---------- */

export function ensureInvoice(w: Workspace, job: Job): Workspace {
  if (w.invoices.some((i) => i.jobId === job.id)) return w
  const quote = w.quotes.find((q) => q.jobId === job.id)
  const inv: Invoice = {
    number: nextInvoiceNo(w), jobId: job.id, sent: null, due: null, paid: null, lastContact: null,
    lines: quote ? quote.lines : splitLines(job.title, job.value, w.company.labourRate),
  }
  return { ...w, invoices: [...w.invoices, inv] }
}

export function ensureQuote(w: Workspace, job: Job): Workspace {
  if (w.quotes.some((q) => q.jobId === job.id)) return w
  return {
    ...w,
    quotes: [...w.quotes, { number: nextQuoteNo(w), jobId: job.id, status: 'draft', sent: null, lastContact: null, lines: splitLines(job.title, job.value, w.company.labourRate) }],
  }
}

/** Moves a job and brings its quote and invoice along. */
export function applyStage(w: Workspace, id: string, stage: Stage): Workspace {
  const job = findJob(w, id)
  if (!job || job.stage === stage) return w
  let next = w
  const settleQuote = (status: Quote['status']) => {
    next = { ...next, quotes: patch(next.quotes, (q) => q.jobId === id && q.status !== status, (q) => ({ ...q, status, decided: status === 'won' || status === 'lost' ? TODAY : undefined })) }
  }
  const dropUnsent = () => { next = { ...next, invoices: next.invoices.filter((i) => i.jobId !== id) } }
  switch (stage) {
    case 'lead':
      settleQuote('draft'); dropUnsent()
      return mapJob(next, id, (j) => logged({ ...j, stage, techId: null, date: null, start: null, end: null, doneAt: undefined, enRoute: false, lateBy: undefined }, 'Moved back to new leads'))
    case 'quoted':
      next = ensureQuote(next, job); dropUnsent()
      next = { ...next, quotes: patch(next.quotes, (q) => q.jobId === id, (q) => ({ ...q, status: 'sent', sent: q.sent ?? TODAY, lastContact: TODAY, decided: undefined, review: settled(q.review) })) }
      return mapJob(next, id, (j) => logged({ ...j, stage, techId: null, date: null, start: null, end: null, doneAt: undefined }, 'Quote sent'))
    case 'scheduled':
      settleQuote('won'); dropUnsent()
      return mapJob(next, id, (j) => logged({ ...j, stage, doneAt: undefined, enRoute: false }, 'Job booked'))
    case 'onsite':
      settleQuote('won'); dropUnsent()
      return mapJob(next, id, (j) => logged({ ...j, stage, doneAt: undefined, enRoute: false, lateBy: undefined }, 'Technician arrived'))
    case 'toinvoice':
      settleQuote('won')
      next = ensureInvoice(next, job)
      next = { ...next, invoices: patch(next.invoices, (i) => i.jobId === id, (i) => ({ ...i, sent: null, due: null, paid: null })) }
      return mapJob(next, id, (j) => logged({
        ...j, stage, enRoute: false, lateBy: undefined, doneAt: NOW_MIN,
        end: j.date === TODAY && j.start !== null && j.start < NOW_MIN ? NOW_MIN : j.end,
        checklist: j.checklist,
      }, `Finished at ${clock(NOW_MIN)}`))
    case 'invoiced':
      settleQuote('won')
      next = ensureInvoice(next, job)
      next = { ...next, invoices: patch(next.invoices, (i) => i.jobId === id, (i) => ({ ...i, sent: i.sent ?? TODAY, due: i.due ?? addDays(TODAY, w.company.termsDays), paid: null })) }
      return mapJob(next, id, (j) => logged({ ...j, stage }, 'Invoice sent'))
    case 'paid':
      next = ensureInvoice(next, job)
      next = { ...next, invoices: patch(next.invoices, (i) => i.jobId === id, (i) => ({ ...i, sent: i.sent ?? TODAY, due: i.due ?? TODAY, paid: TODAY })) }
      return mapJob(next, id, (j) => logged({ ...j, stage }, 'Paid'))
    case 'lost':
      settleQuote('lost')
      return mapJob(next, id, (j) => logged({ ...j, stage, techId: null, date: null, start: null, end: null }, 'Marked lost'))
  }
}

/* ---------- actions ---------- */

export function moveJob(id: string, stage: Stage) {
  const w = getWorkspace(), job = findJob(w, id), gate = stageGate(w, id, stage)
  if (!job || gate === 'blocked') return
  if (gate === 'review') saveQuote(id, w.quotes.find((q) => q.jobId === id)?.lines ?? splitLines(job.title, job.value, w.company.labourRate), true)
  else setWorkspace((x) => applyStage(x, id, stage))
}

export function bookJob(id: string, techId: string, date: string, start: number, end: number) {
  setWorkspace((w) => {
    const name = w.technicians.find((t) => t.id === techId)?.name ?? 'technician'
    const job = findJob(w, id)
    if (!job || stageGate(w, id, 'scheduled') === 'blocked') return w
    const next = job.stage === 'lead' || job.stage === 'quoted' ? applyStage(w, id, 'scheduled') : w
    return mapJob(next, id, (j) => logged({ ...j, techId, date, start, end, lateBy: undefined, enRoute: j.techId === techId ? j.enRoute : false }, `Booked with ${name}`))
  })
}

export const setEnRoute = (id: string) => setWorkspace((w) => mapJob(w, id, (j) => logged({ ...j, enRoute: true }, 'Technician on the way')))
export const updateJob = (id: string, p: Partial<Job>) => audited('Job details changed', () => setWorkspace((w) => mapJob(w, id, (j) => ({ ...j, ...p }))), { key: `job-${id}` })

export function setJobValue(id: string, value: number) {
  audited('Job value changed', () => setWorkspace((w) => {
    const lines = splitLines(findJob(w, id)?.title ?? 'Work', value, w.company.labourRate)
    return {
      ...mapJob(w, id, (j) => ({ ...j, value })),
      quotes: patch(w.quotes, (q) => q.jobId === id && q.status !== 'won', (q) => ({ ...q, lines })),
      invoices: patch(w.invoices, (i) => i.jobId === id && !i.sent, (i) => ({ ...i, lines })),
    }
  }), { key: `value-${id}` })
}

export const toggleCheck = (id: string, checkId: string, by?: string) =>
  audited('Checklist updated', () => setWorkspace((w) => mapJob(w, id, (j) => ({ ...j, checklist: patch(j.checklist, (c) => c.id === checkId, (c) => ({ ...c, done: !c.done })) }))), { by, key: `check-${id}` })

export const addJobNote = (id: string, text: string, by = currentPerson().name) =>
  audited('Note added', () => setWorkspace((w) => mapJob(w, id, (j) => ({ ...j, notes: [...j.notes, { id: uid('n'), at: TODAY, text, by }] }))), { by })

export function deleteJob(id: string) {
  setWorkspace((w) => ({ ...w, jobs: w.jobs.filter((j) => j.id !== id), quotes: w.quotes.filter((q) => q.jobId !== id), invoices: w.invoices.filter((i) => i.jobId !== id) }))
}

export interface NewJob {
  customerId: string; typeId: string; title: string; value: number; urgent: boolean; note: string
  booking: { techId: string; date: string; start: number; end: number } | null
}
export function createJob(n: NewJob) {
  const id = uid('J')
  setWorkspace((w) => {
    const type = w.jobTypes.find((t) => t.id === n.typeId)
    const job: Job = {
      id, customerId: n.customerId, typeId: n.typeId, title: n.title, value: n.value, urgent: n.urgent,
      stage: n.booking ? 'scheduled' : 'lead', created: TODAY, calledAt: clock(NOW_MIN),
      techId: n.booking?.techId ?? null, date: n.booking?.date ?? null, start: n.booking?.start ?? null, end: n.booking?.end ?? null,
      checklist: (type?.checklist ?? []).map((label, i) => ({ id: `c${i}`, label, done: false })),
      notes: n.note ? [{ id: uid('n'), at: TODAY, text: n.note, by: currentPerson().name }] : [],
      log: [{ id: uid('g'), at: TODAY, text: `Called in at ${clock(NOW_MIN)}` }, ...(n.booking ? [{ id: uid('g'), at: TODAY, text: 'Job booked' }] : [])],
    }
    return { ...w, jobs: [...w.jobs, job] }
  })
  return id
}

/* Quotes. Sending one over the limit asks for approval instead, unless the sender may approve it. */
export function saveQuote(jobId: string, lines: Line[], send: boolean, note?: string) {
  setWorkspace((w) => {
    const job = findJob(w, jobId)
    if (!job) return w
    let next = ensureQuote(w, job)
    next = { ...next, quotes: patch(next.quotes, (q) => q.jobId === jobId, (q) => ({ ...q, lines })) }
    next = mapJob(next, jobId, (j) => ({ ...j, value: linesTotal(lines) }))
    if (!send) return next
    if (needsApproval('quote', linesTotal(lines))) {
      const review = { by: currentPerson().name, at: TODAY, note: note?.trim() || undefined }
      next = { ...next, quotes: patch(next.quotes, (q) => q.jobId === jobId, (q) => ({ ...q, status: 'review', decided: undefined, review })) }
      return mapJob(next, jobId, (j) => logged({ ...j, stage: j.stage === 'lost' ? 'lead' : j.stage }, 'Quote sent for approval'))
    }
    return job.stage === 'quoted'
      ? mapJob({ ...next, quotes: patch(next.quotes, (q) => q.jobId === jobId, (q) => ({ ...q, status: 'sent', sent: TODAY, lastContact: TODAY, review: settled(q.review) })) }, jobId, (j) => logged(j, 'Quote sent again'))
      : applyStage(next, jobId, 'quoted')
  })
}
export const followUpQuote = (n: string, message?: string) =>
  setWorkspace((w) => {
    const q = w.quotes.find((x) => x.number === n)
    return q ? mapJob(mapQuote(w, n, (x) => ({ ...x, lastContact: TODAY })), q.jobId, (j) => logged(j, 'Followed up', message)) : w
  })
/** The customer said yes. The job goes back to the desk to be booked in. */
export const acceptQuote = (n: string, signedBy: string) =>
  setWorkspace((w) => {
    const q = w.quotes.find((x) => x.number === n)
    if (!q) return w
    const next = mapQuote(w, n, (x) => ({ ...x, status: 'won', decided: TODAY, signedBy, sent: x.sent ?? TODAY }))
    return mapJob(next, q.jobId, (j) => logged({ ...j, stage: 'scheduled' }, `Quote accepted by ${signedBy}`))
  })
export const loseQuote = (n: string, reason: string) =>
  setWorkspace((w) => {
    const q = w.quotes.find((x) => x.number === n)
    if (!q) return w
    return mapJob(applyStage(w, q.jobId, 'lost'), q.jobId, (j) => logged(j, `Reason: ${reason.toLowerCase()}`))
  })

/* Approvals */
export const approveQuote = (n: string) => {
  const q = getWorkspace().quotes.find((x) => x.number === n)
  if (q?.status === 'review' && !needsApproval('quote', linesTotal(q.lines))) saveQuote(q.jobId, q.lines, true)
}
export const returnQuote = (n: string, reason: string) =>
  setWorkspace((w) => {
    const q = w.quotes.find((x) => x.number === n)
    if (!q?.review) return w
    return mapJob(mapQuote(w, n, (x) => ({ ...x, status: 'draft', review: decided(x.review!, 'returned', reason) })), q.jobId, (j) => logged({ ...j, stage: 'lead' }, 'Quote sent back for changes'))
  })
/** Takes a request back before anyone answers it. */
export const withdraw = (kind: 'quote' | 'order', id: string) =>
  setWorkspace((w) => (kind === 'quote' ? mapQuote(w, id, (q) => ({ ...q, status: 'draft', review: undefined })) : mapOrder(w, id, (o) => ({ ...o, status: 'draft', review: undefined }))))

/* Parts and orders */
const mapOrder = (w: Workspace, n: string, f: (o: Order) => Order): Workspace => ({ ...w, orders: patch(w.orders, (o) => o.number === n, f) })
const shift = (p: Part, place: string, by: number): Part => ({ ...p, stock: { ...p.stock, [place]: Math.max(0, (p.stock[place] ?? 0) + by) } })
const LEAD_DAYS = 3

export function saveOrder(o: { number?: string; supplier: string; lines: OrderLine[]; note?: string }) {
  setWorkspace((w) => {
    const held = needsApproval('order', orderTotal(o))
    const me = currentPerson().name
    const rest = held
      ? { status: 'review' as const, expected: null, review: { by: me, at: TODAY, note: o.note?.trim() || undefined } }
      : { status: 'ordered' as const, expected: addDays(TODAY, LEAD_DAYS) }
    if (o.number) return mapOrder(w, o.number, (x) => ({ ...x, supplier: o.supplier, lines: o.lines, review: settled(x.review), ...rest }))
    const number = `PO-${Math.max(100, ...w.orders.map((x) => Number(x.number.slice(3)))) + 1}`
    return { ...w, orders: [{ number, supplier: o.supplier, lines: o.lines, by: me, created: TODAY, ...rest }, ...w.orders] }
  })
}
export const approveOrder = (n: string) =>
  setWorkspace((w) => mapOrder(w, n, (o) => (o.status === 'review' && o.review && !needsApproval('order', orderTotal(o)) ? { ...o, status: 'ordered', expected: addDays(TODAY, LEAD_DAYS), review: decided(o.review, 'approved') } : o)))
export const returnOrder = (n: string, reason: string) =>
  setWorkspace((w) => mapOrder(w, n, (o) => (o.review ? { ...o, status: 'draft', review: decided(o.review, 'returned', reason) } : o)))
export const cancelOrder = (n: string) => setWorkspace((w) => mapOrder(w, n, (o) => ({ ...o, status: 'cancelled', expected: null })))
/** Everything on the order goes onto the warehouse shelf. */
export const receiveOrder = (n: string) =>
  setWorkspace((w) => {
    const order = w.orders.find((o) => o.number === n)
    if (order?.status !== 'ordered') return w
    const parts = w.parts.map((p) => { const l = order.lines.filter((x) => x.partId === p.id); return l.length ? shift(p, WAREHOUSE, l.reduce((t, x) => t + x.qty, 0)) : p })
    return mapOrder({ ...w, parts }, n, (o) => ({ ...o, status: 'received', received: TODAY }))
  })
export const savePart = (p: Part) =>
  setWorkspace((w) => ({ ...w, parts: w.parts.some((x) => x.id === p.id) ? patch(w.parts, (x) => x.id === p.id, () => p) : [...w.parts, p] }))
export const movePart = (id: string, from: string, to: string, qty: number) =>
  setWorkspace((w) => ({ ...w, parts: patch(w.parts, (p) => p.id === id && (p.stock[from] ?? 0) >= qty, (p) => shift(shift(p, from, -qty), to, qty)) }))
/** Takes parts from the technician's van and puts them on the job. */
export const usePartOnJob = (jobId: string, partId: string, qty: number) =>
  setWorkspace((w) => {
    const from = findJob(w, jobId)?.techId, part = w.parts.find((p) => p.id === partId)
    if (!from || !part || (part.stock[from] ?? 0) < qty) return w
    return mapJob({ ...w, parts: patch(w.parts, (p) => p.id === partId, (p) => shift(p, from, -qty)) }, jobId, (j) => ({ ...j, parts: [...(j.parts ?? []), { id: uid('u'), partId, qty, cost: part.cost, from }] }))
  })
export const returnPart = (jobId: string, useId: string) =>
  setWorkspace((w) => {
    const use = findJob(w, jobId)?.parts?.find((u) => u.id === useId)
    if (!use) return w
    return mapJob({ ...w, parts: patch(w.parts, (p) => p.id === use.partId, (p) => shift(p, use.from, use.qty)) }, jobId, (j) => ({ ...j, parts: j.parts?.filter((u) => u.id !== useId) }))
  })

/* Invoices */
export const remindInvoice = (n: string, message?: string) =>
  setWorkspace((w) => {
    const i = w.invoices.find((x) => x.number === n)
    return i ? mapJob(mapInvoice(w, n, (x) => ({ ...x, lastContact: TODAY })), i.jobId, (j) => logged(j, 'Reminder sent', message)) : w
  })
export const sendInvoices = (numbers: string[]) =>
  setWorkspace((w) => numbers.reduce((acc, n) => applyStage(acc, acc.invoices.find((i) => i.number === n)!.jobId, 'invoiced'), w))
export const payInvoice = (n: string) => setWorkspace((w) => applyStage(w, w.invoices.find((i) => i.number === n)!.jobId, 'paid'))
export const remindInvoices = (numbers: string[]) => numbers.forEach((n) => remindInvoice(n))
export const payInvoices = (numbers: string[]) => numbers.forEach(payInvoice)
export const reopenInvoice = (n: string) => setWorkspace((w) => applyStage(w, w.invoices.find((i) => i.number === n)!.jobId, 'invoiced'))
export const saveInvoiceLines = (n: string, lines: Line[]) =>
  setWorkspace((w) => {
    const i = w.invoices.find((x) => x.number === n)
    return i ? mapJob(mapInvoice(w, n, (x) => ({ ...x, lines })), i.jobId, (j) => ({ ...j, value: linesTotal(lines) })) : w
  })

/** A phone call counts as contact, so the item leaves the chase list. */
export function logCall(customerId: string, outcome: string, note: string, jobId?: string) {
  setWorkspace((w) => {
    const text = `Called: ${outcome.toLowerCase()}`
    let next: Workspace = {
      ...w,
      customers: patch(w.customers, (c) => c.id === customerId, (c) => ({ ...c, notes: [...c.notes, { id: uid('n'), at: TODAY, by: currentPerson().name, text: note ? `${text}. ${note}` : text }] })),
    }
    if (jobId) {
      next = mapJob(next, jobId, (j) => logged(j, text))
      next = {
        ...next,
        quotes: patch(next.quotes, (q) => q.jobId === jobId && q.status === 'sent', (q) => ({ ...q, lastContact: TODAY })),
        invoices: patch(next.invoices, (i) => i.jobId === jobId && !!i.sent && !i.paid, (i) => ({ ...i, lastContact: TODAY })),
      }
    }
    return next
  })
}

/* Customers */
export type CustomerInput = Pick<Customer, 'name' | 'branchId' | 'kind' | 'phone' | 'email' | 'address' | 'access' | 'planId'>
export function createCustomer(input: CustomerInput) {
  const id = uid('c')
  setWorkspace((w) => {
    const plan = w.plans.find((p) => p.id === input.planId)
    return { ...w, customers: [...w.customers, { ...input, id, since: TODAY.slice(0, 7), nextVisit: plan ? addMonths(TODAY, plan.every) : null, equipment: [], notes: [] }] }
  })
  return id
}
export const updateCustomer = (id: string, p: Partial<Customer>) =>
  setWorkspace((w) => ({ ...w, customers: patch(w.customers, (c) => c.id === id, (c) => ({ ...c, ...p })) }))
export function deleteCustomer(id: string) {
  setWorkspace((w) => {
    const gone = new Set(w.jobs.filter((j) => j.customerId === id).map((j) => j.id))
    return {
      ...w,
      customers: w.customers.filter((c) => c.id !== id),
      jobs: w.jobs.filter((j) => !gone.has(j.id)),
      quotes: w.quotes.filter((q) => !gone.has(q.jobId)),
      invoices: w.invoices.filter((i) => !gone.has(i.jobId)),
    }
  })
}
export const addCustomerNote = (id: string, text: string) =>
  audited('Note added', () => setWorkspace((w) => ({ ...w, customers: patch(w.customers, (c) => c.id === id, (c) => ({ ...c, notes: [...c.notes, { id: uid('n'), at: TODAY, by: currentPerson().name, text }] })) })))
export function saveEquipment(customerId: string, e: Omit<Equipment, 'id'> & { id?: string }) {
  const c = getWorkspace().customers.find((x) => x.id === customerId)
  if (!c) return
  updateCustomer(customerId, { equipment: e.id ? patch(c.equipment, (x) => x.id === e.id, () => e as Equipment) : [...c.equipment, { ...e, id: uid('e') }] })
}
export function removeEquipment(customerId: string, id: string) {
  const c = getWorkspace().customers.find((x) => x.id === customerId)
  if (c) updateCustomer(customerId, { equipment: c.equipment.filter((e) => e.id !== id) })
}

/* Service plans */
export function setPlan(customerId: string, planId: string | null) {
  const plan = getWorkspace().plans.find((p) => p.id === planId)
  updateCustomer(customerId, { planId, nextVisit: plan ? addMonths(TODAY, plan.every) : null })
}
export function bookVisit(customerId: string, techId: string, date: string, start: number, end: number) {
  const w = getWorkspace()
  const c = w.customers.find((x) => x.id === customerId)
  const plan = w.plans.find((p) => p.id === c?.planId)
  if (!c || !plan) return ''
  const type = w.jobTypes.find((t) => t.id === (c.kind === 'house' ? 'tuneup' : 'filters')) ?? w.jobTypes[0]
  const id = createJob({ customerId, typeId: type.id, title: 'Plan visit', value: 0, urgent: false, note: '', booking: { techId, date, start, end } })
  updateCustomer(customerId, { nextVisit: addMonths(date, plan.every) })
  return id
}

/* Settings */
export const updateCompany = (p: Partial<Workspace['company']>) => setWorkspace((w) => ({ ...w, company: { ...w.company, ...p } }))
export const savePlan = (p: Workspace['plans'][number]) => setWorkspace((w) => ({ ...w, plans: patch(w.plans, (x) => x.id === p.id, () => p) }))
export const saveJobType = (t: Workspace['jobTypes'][number]) =>
  setWorkspace((w) => ({ ...w, jobTypes: w.jobTypes.some((x) => x.id === t.id) ? patch(w.jobTypes, (x) => x.id === t.id, () => t) : [...w.jobTypes, t] }))
export const removeJobType = (id: string) => setWorkspace((w) => ({ ...w, jobTypes: w.jobTypes.filter((t) => t.id !== id) }))
export const saveTechnician = (t: Technician) =>
  setWorkspace((w) => ({ ...w, technicians: w.technicians.some((x) => x.id === t.id) ? patch(w.technicians, (x) => x.id === t.id, () => t) : [...w.technicians, t] }))
const upsert = <T extends { id: string }>(list: T[], x: T) => (list.some((y) => y.id === x.id) ? patch(list, (y) => y.id === x.id, () => x) : [...list, x])
export const saveRules = (rules: Rules) => setWorkspace((w) => ({ ...w, rules }))
export const saveBranch = (b: Branch) => setWorkspace((w) => ({ ...w, branches: upsert(w.branches, b) }))
export const removeBranch = (id: string) => setWorkspace((w) => (w.branches.length < 2 || w.customers.some((c) => c.branchId === id) ? w : { ...w, branches: w.branches.filter((b) => b.id !== id) }))
/** Someone must always be able to change settings, so the last admin cannot be changed or removed. */
export const isLastAdmin = (w: Workspace, id: string) => {
  const admins = w.people.filter((p) => w.roles.find((r) => r.id === p.roleId)?.permissions.includes('settings'))
  return admins.length === 1 && admins[0].id === id
}
export const savePerson = (p: Person) => setWorkspace((w) => ({ ...w, people: upsert(w.people, p) }))
export const removePerson = (id: string) => setWorkspace((w) => (isLastAdmin(w, id) ? w : { ...w, people: w.people.filter((p) => p.id !== id) }))
export const saveRole = (r: Role) => setWorkspace((w) => ({ ...w, roles: upsert(w.roles, r) }))
