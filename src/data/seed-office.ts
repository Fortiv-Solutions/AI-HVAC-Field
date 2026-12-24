import type { Activity, Order, Part, Workspace } from './types'
import { branches, neighbourhood, people, roles, rules, technicians } from './config'
import { NOW_MIN, TODAY, addDays } from '@/lib/dates'

type Base = Omit<Workspace, 'branches' | 'people' | 'roles' | 'rules' | 'parts' | 'orders' | 'activity'>

const hash = (s: string) => { const h = [...s].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 0x01000193), 0x811c9dc5); return Math.imul(h ^ (h >>> 13), 0x5bd1e995) >>> 0 }

/* Two rows of the map belong to each branch; everyone else is spread evenly. */
const rowOf = new Map(neighbourhood.flatMap((row, y) => row.flatMap((n) => (n ? [[n, y] as const] : []))))
const branchFor = (name: string, i: number) => branches[rowOf.has(name) ? Math.floor(rowOf.get(name)! / 2) : i % branches.length].id

/** Counts are warehouse first, then each van in the order technicians are listed. */
const PARTS: [string, string, string, number, number, number[]][] = [
  ['Furnace filter 16×25', 'HF-1625', 'Halden Supply', 9, 24, [46, 6, 4, 5, 6]],
  ['Flame sensor', 'FS-04', 'Halden Supply', 14, 8, [9, 2, 1, 2, 2]],
  ['Hot surface igniter', 'HS-90', 'Halden Supply', 32, 6, [1, 1, 0, 1, 1]],
  ['Inducer motor', 'IM-220', 'Halden Supply', 148, 2, [1, 0, 0, 0, 1]],
  ['Blower motor', 'BM-500', 'Halden Supply', 189, 2, [3, 1, 0, 0, 0]],
  ['Run capacitor 45/5', 'RC-455', 'Northline Wholesale', 11, 10, [14, 3, 2, 3, 2]],
  ['Contactor 40 A', 'CT-40', 'Northline Wholesale', 18, 6, [4, 1, 1, 1, 1]],
  ['Thermostat Loop T2', 'LT-2', 'Northline Wholesale', 96, 5, [6, 1, 0, 1, 0]],
  ['Condensate pump', 'CN-20', 'Northline Wholesale', 52, 4, [5, 0, 1, 0, 1]],
  ['Refrigerant, 20 lb', 'RF-20', 'Northline Wholesale', 310, 3, [1, 1, 0, 0, 0]],
  ['Circulator pump', 'CP-15', 'Weston Parts', 164, 2, [3, 0, 0, 0, 1]],
  ['Expansion tank', 'ET-30', 'Weston Parts', 46, 3, [5, 0, 0, 0, 1]],
  ['Thermocouple 36 in', 'TC-36', 'Weston Parts', 8, 10, [12, 2, 3, 2, 2]],
  ['Drive belt A48', 'DB-48', 'Weston Parts', 12, 12, [3, 1, 1, 2, 1]],
]
const parts = (): Part[] => PARTS.map(([name, sku, supplier, cost, reorderAt, n]) => ({
  id: sku.toLowerCase(), name, sku, supplier, cost, reorderAt,
  stock: Object.fromEntries(['warehouse', ...technicians.map((t) => t.id)].map((k, i) => [k, n[i]])),
}))
const orders = (): Order[] => [
  { number: 'PO-118', supplier: 'Halden Supply', status: 'received', by: 'Devon Hale', created: '2027-01-04', expected: '2027-01-07', received: '2027-01-07', lines: [{ partId: 'hf-1625', qty: 40, cost: 9 }, { partId: 'fs-04', qty: 10, cost: 14 }] },
  { number: 'PO-119', supplier: 'Weston Parts', status: 'ordered', by: 'Devon Hale', created: '2027-01-12', expected: '2027-01-15', lines: [{ partId: 'db-48', qty: 24, cost: 12 }, { partId: 'et-30', qty: 4, cost: 46 }] },
  { number: 'PO-120', supplier: 'Northline Wholesale', status: 'review', by: 'Devon Hale', created: '2027-01-13', expected: null, lines: [{ partId: 'rf-20', qty: 4, cost: 310 }, { partId: 'ct-40', qty: 10, cost: 18 }], review: { by: 'Devon Hale', at: '2027-01-13', note: 'Two cooling installs next month will use most of what we have.' } },
]

/** The record of the last two weeks, read from the jobs themselves so nothing disagrees. */
function history(w: Base): Activity[] {
  const by = new Map(w.customers.map((c) => [c.id, c]))
  const tech = new Map(w.technicians.map((t) => [t.id, t.name]))
  const from = addDays(TODAY, -14)
  const out: Activity[] = []
  for (const j of w.jobs) j.log.forEach((l, i) => {
    if (l.at < from) return
    const h = hash(j.id)
    const customer = by.get(j.customerId)?.name ?? ''
    const said = /at (\d+):(\d+)/.exec(l.text)
    const spread = l.at === TODAY ? 460 + (h % 130) + i * 22 : 480 + (h % 420) + i * 20
    const min = said ? Number(said[1]) * 60 + Number(said[2]) : l.text === 'Technician arrived' && j.start ? j.start : spread
    const money = /^(Invoice|Paid|Reminder)/.test(l.text), quote = /quote/i.test(l.text)
    const doc = money ? w.invoices.find((x) => x.jobId === j.id) : quote ? w.quotes.find((x) => x.jobId === j.id) : undefined
    out.push({
      id: `h-${j.id}-${i}`, at: l.at, min: Math.min(min, l.at === TODAY ? NOW_MIN : 1020),
      by: /opened$/.test(l.text) ? customer : /^(Technician|Finished)/.test(l.text) ? tech.get(j.techId ?? '') ?? 'Nora Ellis' : money ? 'Mira Castell' : h % 3 ? 'Devon Hale' : 'Nora Ellis',
      area: money ? 'Invoices' : quote ? 'Quotes' : 'Jobs', text: l.text.replace(/^Finished at .*/, 'Job finished').replace(/ at \d+:\d+$/, ''), detail: `${customer}, ${j.title.toLowerCase()}`,
      to: doc ? `/${money ? 'invoices' : 'quotes'}/${doc.number}` : `/pipeline?job=${j.id}`,
    })
  })
  for (const o of orders()) {
    out.push({ id: `h-${o.number}`, at: o.created, min: 870, by: o.by, area: 'Stock', text: o.status === 'review' ? 'Order sent for approval' : 'Order placed', detail: `${o.number}, ${o.supplier}`, to: '/stock/orders' })
    if (o.received) out.push({ id: `h-${o.number}-in`, at: o.received, min: 545, by: o.by, area: 'Stock', text: 'Order received', detail: `${o.number}, ${o.supplier}`, to: '/stock/orders' })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at) || b.min - a.min)
}

/* Two leads whose quotes are over the limit and wait for a yes. */
const ASKED: Record<string, string> = {
  'Hugo Lane': 'Hugo is comparing two companies and wants an answer this week.',
  'Stone Yoga': 'Same unit we fitted in studio one, at last year’s price.',
}

/** Adds branches, people, stock, approvals and history to a set of field records. Also upgrades data saved before they existed. */
export function withOffice(base: Base): Workspace {
  const customers = base.customers.map((c, i) => (c.branchId ? c : { ...c, branchId: branchFor(c.name, i) }))
  const nameOf = new Map(customers.map((c) => [c.id, c.name]))
  const quotes = base.quotes.map((q) => (q.status === 'sent' && !q.review && q.sent && q.lines.reduce((t, l) => t + l.amount, 0) > rules.quoteLimit
    ? { ...q, review: { by: 'Devon Hale', at: q.sent, decision: 'approved' as const, decidedBy: 'Nora Ellis', decidedAt: q.sent } } : q))
  let no = Math.max(400, ...quotes.map((q) => Number(q.number.slice(2))))
  for (const j of base.jobs) {
    const note = ASKED[nameOf.get(j.customerId) ?? '']
    if (!note || j.stage !== 'lead' || quotes.some((q) => q.jobId === j.id)) continue
    const labour = Math.round((j.value * 0.3) / base.company.labourRate)
    quotes.push({
      number: `Q-${++no}`, jobId: j.id, status: 'review', sent: null, lastContact: null,
      lines: [{ id: 'l1', label: 'Equipment and parts', amount: j.value - labour * base.company.labourRate }, { id: 'l2', label: 'Labor', detail: `${labour} hours`, amount: labour * base.company.labourRate }],
      review: { by: 'Devon Hale', at: addDays(TODAY, -1), note },
    })
  }
  const next = { ...base, customers, quotes }
  return structuredClone({ ...next, branches, people, roles, rules, parts: parts(), orders: orders(), activity: history(next) })
}
