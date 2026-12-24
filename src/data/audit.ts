import type { Activity, Area, Workspace } from './types'
import { currentPerson } from './access'
import { getWorkspace, setWorkspace } from './store'
import { NOW_MIN, TODAY } from '@/lib/dates'
import { uid } from '@/lib/format'

const LIMIT = 600

/** Records that are new, gone or different. Unchanged ones keep their identity. */
function changed<T>(a: T[], b: T[], key: (x: T) => string) {
  if (a === b) return []
  const was = new Map(a.map((x) => [key(x), x])), is = new Map(b.map((x) => [key(x), x]))
  return [...new Set([...was.keys(), ...is.keys()])].filter((k) => was.get(k) !== is.get(k)).map((k) => ({ old: was.get(k), now: is.get(k) }))
}

/** Works out which record a change was about, so entries can say so and link to it. */
export function subject(a: Workspace, b: Workspace): { area: Area; detail?: string; to?: string } {
  const order = changed(a.orders, b.orders, (x) => x.number)[0]
  if (order) { const o = (order.now ?? order.old)!; return { area: 'Stock', detail: `${o.number}, ${o.supplier}`, to: '/stock/orders' } }
  const jobs = changed(a.jobs, b.jobs, (x) => x.id)
  const part = changed(a.parts, b.parts, (x) => x.id)[0]
  if (part && !jobs.length) return { area: 'Stock', detail: (part.now ?? part.old)!.name, to: '/stock' }
  const customers = changed(a.customers, b.customers, (x) => x.id)
  const named = (id: string) => (b.customers.find((c) => c.id === id) ?? a.customers.find((c) => c.id === id))?.name ?? 'Customer'
  const jobAdded = jobs.some((j) => !j.old)
  if (customers.length === 1 && !jobAdded) { const c = (customers[0].now ?? customers[0].old)!; return { area: 'Customers', detail: c.name, to: customers[0].now ? `/customers/${c.id}` : undefined } }
  const invoices = changed(a.invoices, b.invoices, (x) => x.number), quotes = changed(a.quotes, b.quotes, (x) => x.number)
  const job = jobs[0] && (jobs[0].now ?? jobs[0].old)!
  const about = job ? `${named(job.customerId)}, ${job.title.toLowerCase()}` : undefined
  const onFloor = jobs.some((j) => j.old?.stage !== j.now?.stage && ['lead', 'scheduled', 'onsite', 'toinvoice'].includes(j.now?.stage ?? 'lead'))
  if (!onFloor && invoices.length) return { area: 'Invoices', detail: invoices.length > 1 ? `${invoices.length} invoices` : about ?? invoices[0].now?.number, to: invoices.length === 1 && invoices[0].now ? `/invoices/${invoices[0].now.number}` : '/invoices' }
  if (!onFloor && quotes.length) return { area: 'Quotes', detail: about ?? quotes[0].now?.number, to: quotes[0].now ? `/quotes/${quotes[0].now.number}` : '/quotes' }
  if (job) return { area: 'Jobs', detail: about, to: jobs[0].now ? `/pipeline?job=${job.id}` : undefined }
  return { area: 'Settings' }
}

export function record(before: Workspace, text: string, o: { by?: string; key?: string } = {}) {
  const after = getWorkspace()
  if (before === after) return
  const entry: Activity = { id: uid('a'), at: TODAY, min: NOW_MIN, by: o.by ?? currentPerson().name, text, key: o.key, ...subject(before, after) }
  setWorkspace((w) => {
    const last = w.activity[0]
    const rest = o.key && last?.key === o.key && last.by === entry.by ? w.activity.slice(1) : w.activity
    return { ...w, activity: [entry, ...rest].slice(0, LIMIT) }
  })
}
/** Runs a change and writes it down. Everything a person does goes through here or through `act`. */
export function audited(text: string, run: () => void, o?: { by?: string; key?: string }) {
  const before = getWorkspace()
  run()
  record(before, text, o)
}
