import { splitLines } from '@/data/seed'
import { buildReport, moneyOwed } from '@/data/report'
import { waitingRequests } from '@/data/reviews'
import { customerMap, daysLate, daysQuiet, isCold, isLate, isUnpaid, isWorn, jobMap, jobsByCustomer, jobsOn, linesTotal, needsBooking, openSlots, techStatus, visitDueIn } from '@/data/select'
import { WAREHOUSE, isLow, onHand, onOrder, suggestedQty } from '@/data/stock'
import type { Permission } from '@/data/types'
import { TODAY, clock, clockLong, yearsOld } from '@/lib/dates'
import { customerSummary, forecast, planToday, winChance } from './insights'
import { findCustomers, findParts, plain } from './parse'
import type { Ctx, Proposal, When } from './types'

interface Schema { type: 'object'; properties: Record<string, { type: 'string' | 'integer' | 'boolean'; description?: string; enum?: string[] }>; required: string[]; additionalProperties: false }
type Input = Record<string, string | number | boolean | undefined>
interface Tool { name: string; description: string; input_schema: Schema; needs?: Permission; run: (i: Input, x: Ctx) => { data: unknown } | { propose: Proposal[] } }

const obj = (properties: Schema['properties'] = {}, required: string[] = []): Schema => ({ type: 'object', properties, required, additionalProperties: false })
const str = (description: string) => ({ type: 'string' as const, description })
const int = (description: string) => ({ type: 'integer' as const, description })
const fail = (why: string): never => { throw new Error(why) }
const WHEN = { technician_id: str('From find_open_times or get_schedule'), date: str('YYYY-MM-DD'), start: str('24-hour HH:MM'), minutes: int('Length in minutes') }

function when(i: Input, x: Ctx): When {
  const tech = x.full.technicians.find((t) => t.id === i.technician_id && t.active) ?? fail('No active technician has that id.')
  const m = /^(\d{1,2}):(\d\d)$/.exec(String(i.start)), date = String(i.date), minutes = Number(i.minutes)
  if (!m || !/^\d{4}-\d\d-\d\d$/.test(date) || date < TODAY || !(minutes >= 30 && minutes <= 600)) return fail('Give a date from today on, a start as HH:MM and 30 to 600 minutes.')
  const start = Number(m[1]) * 60 + Number(m[2])
  return { techId: tech.id, date, start, end: Math.min(1439, start + minutes) }
}
const customer = (id: unknown, x: Ctx) => x.w.customers.find((c) => c.id === id) ?? fail('No customer has that id. Use find_customer first.')
const inv = (n: unknown, x: Ctx) => x.w.invoices.find((v) => v.number === String(n)) ?? fail('There is no invoice with that number.')
const owner = (x: Ctx, jobId: string) => { const j = jobMap(x.w.jobs).get(jobId), c = j && customerMap(x.w.customers).get(j.customerId); return { customer: c?.name, customer_id: c?.id, work: j?.title } }

/** What Claude can use. Reading returns records; every change comes back as a proposal for a person to approve. */
export const TOOLS: Tool[] = [
  { name: 'get_plan_for_today', description: 'The ranked list of what needs doing today and why. Use for "what should I do" questions.', input_schema: obj(), run: (_, x) => ({ data: planToday(x).map((s) => ({ title: s.title, why: s.why, proposals: s.proposals })) }) },
  { name: 'find_customer', description: 'Finds customers by name, street or phone. Returns ids for the other tools.', input_schema: obj({ query: str('Name, street or phone') }, ['query']), run: (i, x) => { const q = plain(String(i.query)); const list = [...new Set([...findCustomers(x.w, q), ...x.w.customers.filter((c) => plain(`${c.name} ${c.address} ${c.phone}`).includes(q))])]; return { data: list.slice(0, 10).map((c) => ({ id: c.id, name: c.name, address: c.address, phone: c.phone })) } } },
  { name: 'get_customer', description: 'Everything about one customer: summary, equipment, jobs, notes.', input_schema: obj({ customer_id: str('From find_customer') }, ['customer_id']), run: (i, x) => {
    const c = customer(i.customer_id, x), jobs = (jobsByCustomer(x.w.jobs).get(c.id) ?? []).toSorted((a, b) => (b.date ?? b.created).localeCompare(a.date ?? a.created))
    return { data: { id: c.id, name: c.name, phone: c.phone, address: c.address, access: c.access, plan: x.w.plans.find((p) => p.id === c.planId)?.name ?? null, next_visit: c.nextVisit, summary: customerSummary(x.w, c).text, equipment: c.equipment.map((e) => ({ type: e.type, model: e.model, years: yearsOld(e.installed), past_usual_life: isWorn(e) })), jobs: jobs.slice(0, 12).map((j) => ({ job_id: j.id, title: j.title, stage: j.stage, date: j.date, value: j.value })), notes: c.notes.slice(-5).map((n) => ({ at: n.at, by: n.by, text: n.text })) } }
  } },
  { name: 'list_invoices', description: 'Invoices with amounts and how late they are.', input_schema: obj({ which: { type: 'string', enum: ['late', 'unpaid', 'ready_to_send', 'recently_paid'] } }, ['which']), run: (i, x) => {
    const pick = { late: x.w.invoices.filter(isLate), unpaid: x.w.invoices.filter(isUnpaid), ready_to_send: x.w.invoices.filter((v) => !v.sent && !v.paid), recently_paid: x.w.invoices.filter((v) => v.paid).sort((a, b) => b.paid!.localeCompare(a.paid!)).slice(0, 15) }[String(i.which)] ?? []
    return { data: pick.map((v) => ({ number: v.number, ...owner(x, v.jobId), amount: linesTotal(v.lines), due: v.due, paid: v.paid, days_late: daysLate(v), last_contact: v.lastContact })) }
  } },
  { name: 'list_open_quotes', description: 'Quotes waiting for an answer, with the chance of winning each one worked out from past quotes of the same age.', input_schema: obj(), run: (_, x) => ({ data: x.w.quotes.filter((q) => q.status === 'sent').map((q) => ({ number: q.number, ...owner(x, q.jobId), amount: linesTotal(q.lines), sent: q.sent, days_quiet: daysQuiet(q), going_cold: isCold(q, x.w.company), chance: winChance(x.w, q) })) }) },
  { name: 'get_schedule', description: 'Bookings for one day, where each technician is now, and jobs that still need booking.', input_schema: obj({ date: str('YYYY-MM-DD') }, ['date']), run: (i, x) => ({ data: { bookings: jobsOn(x.full.jobs, String(i.date)).sort((a, b) => a.start! - b.start!).map((j) => ({ job_id: j.id, ...owner({ ...x, w: x.full }, j.id), technician: x.full.technicians.find((t) => t.id === j.techId)?.name, technician_id: j.techId, start: clockLong(j.start!), end: clockLong(j.end!), stage: j.stage, minutes_late: j.lateBy ?? 0 })), technicians: x.full.technicians.filter((t) => t.active).map((t) => ({ id: t.id, name: t.name, now: techStatus(x.full, t.id, clock).text })), needs_booking: needsBooking(x.w.jobs).map((j) => ({ job_id: j.id, ...owner(x, j.id), urgent: !!j.urgent })) } }) },
  { name: 'find_open_times', description: 'Real gaps in the diary, soonest first. Always use this before proposing a booking.', input_schema: obj({ minutes: int('Length needed, usually 120'), date: str('YYYY-MM-DD'), customer_id: str('For drive times, if known') }, ['minutes', 'date']), run: (i, x) => ({ data: openTimes(x, String(i.date), Number(i.minutes), String(i.customer_id ?? '')) }) },
  { name: 'list_plan_visits', description: 'Service plan visits that are overdue or due within 30 days.', input_schema: obj(), run: (_, x) => ({ data: x.w.customers.filter((c) => visitDueIn(c) <= 30).map((c) => ({ customer_id: c.id, name: c.name, due: c.nextVisit, days_overdue: Math.max(0, -visitDueIn(c)) })) }) },
  { name: 'list_parts', description: 'Stock counts by place, reorder points and what is on order.', input_schema: obj({ query: str('Part name or number, or empty for all'), low_only: { type: 'boolean' } }), run: (i, x) => ({ data: (i.query ? findParts(x.full, String(i.query)) : x.full.parts).filter((p) => !i.low_only || isLow(p)).map((p) => ({ part_id: p.id, name: p.name, supplier: p.supplier, cost: p.cost, on_hand: onHand(p), warehouse: p.stock[WAREHOUSE] ?? 0, reorder_at: p.reorderAt, low: isLow(p), on_order: onOrder(x.full, p.id), suggested_quantity: suggestedQty(p) })) }) },
  { name: 'get_report', description: 'Money received by month, kind of work and technician, win rate and money owed by age.', needs: 'reports', input_schema: obj({ months: int('How many months back, 1 to 24') }, ['months']), run: (i, x) => { const r = buildReport(x.w, Math.min(24, Math.max(1, Number(i.months) || 12)), null); return { data: { months: r.months, total: r.total, paid_invoices: r.jobs, win_rate_percent: r.winRate, days_to_pay: r.daysToPay, by_kind: r.cats, by_technician: r.techs.map((t) => ({ name: t.tech.name, jobs: t.jobs, total: t.total })), owed: moneyOwed(x.w) } } } },
  { name: 'get_forecast', description: 'Money expected over the next four weeks, estimated from how long past invoices took to be paid.', needs: 'reports', input_schema: obj(), run: (_, x) => ({ data: forecast(x.w) }) },
  { name: 'list_approvals', description: 'Quotes and orders waiting for approval. Only a person can decide these.', input_schema: obj(), run: (_, x) => ({ data: waitingRequests(x.w).map((r) => ({ id: r.id, kind: r.kind, name: r.name, total: r.total, asked_by: r.review.by, note: r.review.note })) }) },

  { name: 'propose_booking', description: 'Offers to book or move an existing job. Needs a real gap from find_open_times.', input_schema: obj({ job_id: str('From get_customer or get_schedule'), ...WHEN }, ['job_id', 'technician_id', 'date', 'start', 'minutes']), run: (i, x) => { if (!x.w.jobs.some((j) => j.id === i.job_id)) fail('No job has that id.'); return { propose: [{ kind: 'assign', jobId: String(i.job_id), ...when(i, x) }] } } },
  { name: 'propose_plan_visit', description: 'Offers to book a service plan visit.', input_schema: obj({ customer_id: str('From list_plan_visits'), ...WHEN }, ['customer_id', 'technician_id', 'date', 'start', 'minutes']), run: (i, x) => { if (!customer(i.customer_id, x).planId) fail('That customer is not on a plan.'); return { propose: [{ kind: 'visit', customerId: String(i.customer_id), ...when(i, x) }] } } },
  { name: 'propose_reminder', description: 'Offers to send a payment reminder. Write the message in plain, polite words with the real amount and invoice number.', input_schema: obj({ invoice_number: str('Four digits'), message: str('The whole message, signed with the company name') }, ['invoice_number', 'message']), run: (i, x) => { if (!isUnpaid(inv(i.invoice_number, x))) fail('That invoice is not waiting to be paid.'); return { propose: [{ kind: 'remind', number: String(i.invoice_number), message: String(i.message).slice(0, 3000) }] } } },
  { name: 'propose_follow_up', description: 'Offers to follow up a quote with a message.', input_schema: obj({ quote_number: str('Like Q-401'), message: str('The whole message, signed with the company name') }, ['quote_number', 'message']), run: (i, x) => { if (x.w.quotes.find((q) => q.number === i.quote_number)?.status !== 'sent') fail('That quote is not waiting for an answer.'); return { propose: [{ kind: 'followUp', number: String(i.quote_number), message: String(i.message).slice(0, 3000) }] } } },
  { name: 'propose_send_invoice', description: 'Offers to send an invoice that is ready.', input_schema: obj({ invoice_number: str('Four digits') }, ['invoice_number']), run: (i, x) => { if (inv(i.invoice_number, x).sent) fail('That invoice was already sent.'); return { propose: [{ kind: 'sendInvoice', number: String(i.invoice_number) }] } } },
  { name: 'propose_order', description: 'Offers to order one part from its supplier.', needs: 'stock', input_schema: obj({ part_id: str('From list_parts'), quantity: int('1 to 500') }, ['part_id', 'quantity']), run: (i, x) => { const p = x.full.parts.find((v) => v.id === i.part_id) ?? fail('No part has that id.'), qty = Number(i.quantity); if (!(qty >= 1 && qty <= 500)) fail('Quantity must be 1 to 500.'); return { propose: [{ kind: 'order', supplier: p.supplier, lines: [{ partId: p.id, qty, cost: p.cost }] }] } } },
  { name: 'propose_job', description: 'Offers to add a new job for an existing customer, without a time.', input_schema: obj({ customer_id: str('From find_customer'), job_type_id: str('One of the ids in your instructions'), urgent: { type: 'boolean' }, note: str('What the customer said') }, ['customer_id', 'job_type_id', 'urgent', 'note']), run: (i, x) => { const c = customer(i.customer_id, x), t = x.w.jobTypes.find((v) => v.id === i.job_type_id) ?? fail('No job type has that id.'); return { propose: [{ kind: 'job', draft: { customerId: c.id, newName: '', phone: '', address: '', typeId: t.id, value: t.price, urgent: !!i.urgent, note: String(i.note).slice(0, 500), booking: null, found: [] } }] } } },
  { name: 'propose_quote', description: 'Offers to save a draft quote. The person checks it before it goes out.', input_schema: obj({ customer_id: str('From find_customer'), job_type_id: str('One of the ids in your instructions'), title: str('A few words, like New furnace'), total: int('Whole dollars') }, ['customer_id', 'job_type_id', 'title', 'total']), run: (i, x) => { const c = customer(i.customer_id, x), t = x.w.jobTypes.find((v) => v.id === i.job_type_id) ?? fail('No job type has that id.'), total = Number(i.total); if (!(total > 0 && total < 1_000_000)) fail('The total must be a positive number of dollars.'); return { propose: [{ kind: 'quote', customerId: c.id, typeId: t.id, title: String(i.title).slice(0, 80), lines: splitLines(String(i.title), total, x.w.company.labourRate) }] } } },
]

function openTimes(x: Ctx, date: string, minutes: number, customerId: string) {
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !(minutes >= 30 && minutes <= 600)) return fail('Give a date as YYYY-MM-DD and 30 to 600 minutes.')
  return openSlots(x.full, { id: '', customerId }, minutes, date).map((s) => ({ technician: s.tech.name, technician_id: s.tech.id, date, start: `${String(Math.floor(s.start / 60)).padStart(2, '0')}:${String(s.start % 60).padStart(2, '0')}`, minutes, drive_minutes: s.minutesAway }))
}

/** Checks a tool call the way the server would, because nothing else has. */
export function checkInput(t: Tool, raw: unknown): Input {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('The input must be an object.')
  const i = raw as Record<string, unknown>
  for (const k of t.input_schema.required) if (i[k] === undefined) fail(`${k} is missing.`)
  for (const [k, v] of Object.entries(i)) {
    const p = t.input_schema.properties[k]
    if (!p) fail(`${k} is not a field of ${t.name}.`)
    if (v !== undefined && (p.type === 'integer' ? !Number.isInteger(v) : typeof v !== p.type)) fail(`${k} must be ${p.type === 'integer' ? 'a whole number' : `a ${p.type}`}.`)
    if (p.enum && !p.enum.includes(String(v))) fail(`${k} must be one of ${p.enum.join(', ')}.`)
  }
  return i as Input
}
/** Runs one call. Roles are checked here as well, so a tool never shows more than the person may see. */
export function runTool(name: string, raw: unknown, x: Ctx): { content: string; proposals: Proposal[]; error: boolean } {
  try {
    const t = TOOLS.find((v) => v.name === name) ?? fail(`There is no tool called ${name}.`)
    if (t.needs && !x.can(t.needs)) fail('This is not part of the person’s role. Tell them so.')
    const r = t.run(checkInput(t, raw), x)
    return 'propose' in r ? { content: 'Shown to the person as a card. It is NOT done until they approve it.', proposals: r.propose, error: false } : { content: JSON.stringify(r.data), proposals: [], error: false }
  } catch (e) { return { content: e instanceof Error ? e.message : 'That did not work.', proposals: [], error: true } }
}
