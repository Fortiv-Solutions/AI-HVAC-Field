import type { Customer, Invoice, Job, Quote } from '@/data/types'
import { splitLines } from '@/data/seed'
import { buildReport } from '@/data/report'
import { waitingRequests } from '@/data/reviews'
import { conflictFor, customerMap, daysLate, daysQuiet, isCold, isLate, isServiceDue, isUnpaid, jobMap, jobsByCustomer, jobsOn, linesTotal, needsBooking, nextOpening, pipelineJobs, stageLabel, techStatus, visitDueIn } from '@/data/select'
import { WAREHOUSE, inVans, isLow, needsOrder, onHand, onOrder, suggestedQty } from '@/data/stock'
import { TODAY, addMonths, clock, clockLong, clockRange, monthOf, nearDate, shortDate } from '@/lib/dates'
import { cap, count, firstName, isAre, money, plural, sum } from '@/lib/format'
import { customerSummary, forecast, orderProposals, planToday, visitProposals, winChance } from './insights'
import { findGap, readJob } from './intake'
import { findCustomers, findDay, findMoney, findMonth, findNumber, findParts, findTech, findTime, findWork, monthLabel, plain } from './parse'
import type { Ctx, Reply, Row } from './types'

/* The built-in assistant. It matches a question to the records with rules, on this device. It is not a language model and never pretends to be one. */

const nameIn = (x: Ctx, jobId: string) => customerMap(x.w.customers).get(jobMap(x.w.jobs).get(jobId)?.customerId ?? '')?.name ?? 'Customer'
const invRow = (x: Ctx, i: Invoice): Row => ({ title: nameIn(x, i.jobId), note: `Invoice ${i.number}, ${!i.sent ? 'ready to send' : i.paid ? `paid ${shortDate(i.paid)}` : isLate(i) ? `${daysLate(i)} ${plural(daysLate(i), 'day')} late` : `due ${nearDate(i.due!)}`}`, value: money(linesTotal(i.lines)), hot: isLate(i), to: `/invoices/${i.number}` })
const quoteRow = (x: Ctx, q: Quote): Row => { const ch = winChance(x.w, q); return { title: nameIn(x, q.jobId), note: `${q.number}, ${q.status === 'sent' ? `${daysQuiet(q)} ${plural(daysQuiet(q), 'day')} quiet${ch ? `, ${ch.percent}% likely` : ''}` : q.status}`, value: money(linesTotal(q.lines)), hot: isCold(q, x.w.company), to: `/quotes/${q.number}` } }
const custRow = (c: Customer): Row => ({ title: c.name, note: c.address, to: `/customers/${c.id}` })
const jobRow = (x: Ctx, j: Job): Row => ({ title: nameIn(x, j.id), note: `${j.title}${j.date && j.start !== null ? `, ${nearDate(j.date)} ${clockRange(j.start, j.end!)}` : `, ${stageLabel(j.stage).toLowerCase()}`}`, value: j.value ? money(j.value) : undefined, hot: !!j.lateBy, to: `/pipeline?job=${j.id}` })
const noRole = (what: string): Reply => ({ text: `${what} not part of your role, so I left them out. Someone who can change settings can add them.` })
const which = (list: Customer[], what: string): Reply => ({ text: `${cap(count(list.length, 'customer'))} match that name. Which one ${what}?`, rows: list.slice(0, 6).map(custRow), ask: list.slice(0, 3).map((c) => `Tell me about ${c.name}`) })

/** The one customer a message is about, from its words or from the last answer. */
function subject(x: Ctx, text: string): { c?: Customer; many?: Customer[] } {
  const hits = findCustomers(x.w, text)
  if (hits.length === 1) return { c: hits[0] }
  if (hits.length > 1) return { many: hits }
  return /\b(them|they|their|him|her|he|she|it|this|that|this customer|that one)\b/.test(plain(text)) && x.about ? { c: x.w.customers.find((c) => c.id === x.about) } : {}
}
const jobsOf = (x: Ctx, c: Customer) => jobsByCustomer(x.w.jobs).get(c.id) ?? []
const invoicesOf = (x: Ctx, c: Customer) => { const ids = new Set(jobsOf(x, c).map((j) => j.id)); return x.w.invoices.filter((i) => ids.has(i.jobId)) }
const quotesOf = (x: Ctx, c: Customer) => { const ids = new Set(jobsOf(x, c).map((j) => j.id)); return x.w.quotes.filter((q) => ids.has(q.jobId)) }

/* ---------- things to do ---------- */
function remind(text: string, x: Ctx): Reply {
  const number = findNumber(text, 'invoice'), byNumber = number ? x.w.invoices.find((i) => i.number === number) : undefined
  const { c, many } = byNumber ? {} : subject(x, text)
  if (many) return which(many, 'should I remind')
  const late = x.w.invoices.filter((i) => isLate(i)).sort((a, b) => daysLate(b) - daysLate(a)), todo = late.filter((i) => i.lastContact !== TODAY)
  const list = byNumber ? [byNumber] : c ? invoicesOf(x, c).filter(isUnpaid) : todo
  if (c && !list.length) return { text: `${c.name} does not owe anything.`, about: c.id }
  if (!list.length) return { text: late.length ? 'Everyone who is late has already been contacted today.' : 'Nobody is late, so there is nobody to remind.' }
  if (list.length === 1 && list[0].lastContact === TODAY) return { text: `${nameIn(x, list[0].jobId)} was already contacted today. I would leave it until tomorrow.`, rows: [invRow(x, list[0])], about: c?.id }
  return { text: `${list.length === 1 ? 'Here is a reminder' : `Here are ${count(list.length, 'reminder')}`} for ${money(sum(list, (i) => linesTotal(i.lines)))}. Edit the words first if you like.`, proposals: list.map((i) => ({ kind: 'remind', number: i.number })), about: c?.id }
}
function followUp(text: string, x: Ctx): Reply {
  const number = findNumber(text, 'quote'), one = number ? x.w.quotes.find((q) => q.number === number) : undefined
  if (number && !one) return { text: `There is no quote ${number}${x.w === x.full ? '' : ' in this branch'}.` }
  const { c, many } = one ? {} : subject(x, text)
  if (many) return which(many, 'should I follow up')
  const list = (one ? [one] : c ? quotesOf(x, c) : x.w.quotes.filter((q) => isCold(q, x.w.company))).filter((q) => q.status === 'sent')
  if (!list.length) return { text: one || c ? `${c?.name ?? number} has no quote waiting for an answer.` : 'Every quote has been followed up. None are going cold.', about: c?.id }
  const best = list.map((q) => ({ q, p: winChance(x.w, q) })).sort((a, b) => (b.p?.percent ?? 0) * linesTotal(b.q.lines) - (a.p?.percent ?? 0) * linesTotal(a.q.lines))
  return { text: list.length === 1 ? `${nameIn(x, list[0].jobId)} has been quiet for ${daysQuiet(list[0])} ${plural(daysQuiet(list[0]), 'day')}. The quote went out ${nearDate(list[0].sent!)}.${best[0].p ? ` ${best[0].p.why}` : ''}` : `${cap(count(list.length, 'quote'))} ${isAre(list.length)} going cold, best chance first. Start with ${nameIn(x, best[0].q.jobId)}.`, proposals: best.map(({ q }) => ({ kind: 'followUp', number: q.number })), about: c?.id }
}
function sendInvoice(text: string, x: Ctx): Reply {
  const { c, many } = subject(x, text), number = findNumber(text, 'invoice')
  if (many) return which(many, 'should I invoice')
  const list = (number ? x.w.invoices.filter((i) => i.number === number) : c ? invoicesOf(x, c) : x.w.invoices).filter((i) => !i.sent && !i.paid)
  if (!list.length) return { text: 'No invoices are waiting to go out. One is drafted each time a job is finished.', about: c?.id }
  return { text: `${cap(count(list.length, 'invoice'))} ready to send, ${money(sum(list, (i) => linesTotal(i.lines)))} in all.`, proposals: list.map((i) => ({ kind: 'sendInvoice', number: i.number })), about: c?.id }
}
function markPaid(text: string, x: Ctx): Reply {
  const number = findNumber(text, 'invoice'), { c, many } = number ? {} : subject(x, text)
  if (many) return which(many, 'paid')
  const list = (number ? x.w.invoices.filter((i) => i.number === number) : c ? invoicesOf(x, c) : []).filter(isUnpaid)
  if (!list.length) return { text: number || c ? 'I could not find an unpaid invoice there.' : 'Tell me which invoice was paid, by number or by customer.', about: c?.id }
  return { text: 'Check the amount matches what arrived.', proposals: list.map((i) => ({ kind: 'markPaid', number: i.number })), about: c?.id }
}
function book(text: string, x: Ctx): Reply {
  const { c, many } = subject(x, text), tech = findTech(x.full, text), day = findDay(text), time = findTime(text)
  if (many) return which(many, 'should I book')
  const visit = /\b(plan )?visits?\b/.test(plain(text))
  if (visit) {
    const due = c ? [c] : x.w.customers.filter(isServiceDue).sort((a, b) => a.nextVisit!.localeCompare(b.nextVisit!))
    if (c && !c.planId) return { text: `${c.name} is not on a plan, so there is no visit to book.`, about: c.id }
    if (!due.length) return { text: 'No plan visits are due this week.' }
    let list = visitProposals(x.w, x.full, due)
    if (c && (tech || day || time)) { const g = findGap(x.full, { id: '', customerId: c.id }, 120, day ?? list[0]?.date ?? TODAY, tech?.id, time?.at); if (g) list = [{ kind: 'visit', customerId: c.id, ...g }] }
    return { text: list.length === 1 ? 'This is the first good gap.' : `Here is a gap for each of the ${count(list.length, 'visit')}. None of them overlap.`, proposals: list, about: c?.id }
  }
  const open = needsBooking(x.w.jobs)
  const mine = c ? jobsOf(x, c).filter((j) => j.stage === 'scheduled' || (j.stage === 'lead' && j.urgent)).sort((a, b) => Number(!!a.techId) - Number(!!b.techId)) : []
  const job = c ? mine[0] ?? jobsOf(x, c).find((j) => j.stage === 'lead' || j.stage === 'quoted') : open[0]
  if (!job) return c ? { text: `${c.name} has no open job to book. Tell me what they need and I will add one.`, ask: [`New job for ${c.name}: furnace tune-up`], about: c.id } : { text: 'Every job already has a technician.', ask: ['Who is free this afternoon?'] }
  if (tech && !tech.active) return { text: `${tech.name} is off the schedule. Pick someone else, or put them back in Settings, Team.` }
  const minutes = job.start !== null && job.end !== null ? job.end - job.start : x.w.jobTypes.find((t) => t.id === job.typeId)?.minutes ?? 120
  const from = nextOpening(x.full, job, minutes), date = day ?? (tech || time ? TODAY : from?.date ?? TODAY), name = nameIn(x, job.id)
  const gap = findGap(x.full, job, minutes, date, tech?.id, time?.at) ?? null
  if (!gap) {
    const other = from ? { kind: 'assign' as const, jobId: job.id, techId: from.tech.id, date: from.date, start: from.start, end: from.end } : null
    return { text: `${tech ? firstName(tech.name) : 'Nobody'} has ${tech ? 'no' : 'a'} gap long enough ${nearDate(date)}${time ? ` from ${clockLong(time.at)}` : ''}.${other ? ' This is the next opening.' : ''}`, proposals: other ? [other] : undefined, about: job.customerId }
  }
  const busy = time?.exact && tech && gap.start !== time.at ? conflictFor(x.full.jobs, tech.id, date, time.at, time.at + minutes, job.id) : null
  const early = time?.exact && gap.start !== time.at
  const text2 = busy ? `${firstName(tech!.name)} is at ${customerMap(x.full.customers).get(busy.customerId)?.name} until ${clockLong(busy.end!)}, so this is the next gap.` : early ? `${clockLong(time!.at)} is taken. This is the closest after it.` : `${firstName(x.full.technicians.find((t) => t.id === gap.techId)!.name)} can take ${name}.`
  return { text: text2, proposals: [{ kind: 'assign', jobId: job.id, ...gap }], about: job.customerId }
}
function order(text: string, x: Ctx): Reply {
  if (!x.can('stock')) return noRole('Parts orders are')
  const parts = /\b(low|all|everything|what we need|parts)\b/.test(plain(text)) ? [] : findParts(x.full, text)
  if (parts.length && parts.length < 4) {
    const qty = Number(/\b(\d{1,3})\b(?!\s?(in|lb|a|\/|x|×)\b)/.exec(plain(text))?.[1]) || 0
    return { text: parts.length > 1 ? 'More than one part fits. Approve the ones you meant.' : `${onHand(parts[0])} on hand, reorder at ${parts[0].reorderAt}${onOrder(x.full, parts[0].id) ? `, ${onOrder(x.full, parts[0].id)} already on the way` : ''}.`, proposals: parts.map((p) => ({ kind: 'order', supplier: p.supplier, lines: [{ partId: p.id, qty: qty || suggestedQty(p), cost: p.cost }] })) }
  }
  const list = orderProposals(x.full)
  if (!list.length) return { text: 'Nothing needs ordering. Every low part is already on the way.' }
  return { text: `${cap(count(sum(list, (o) => o.lines.length), 'part'))} running low with nothing on order. This gets each one back to twice its reorder point.`, proposals: list }
}
function writeQuote(text: string, x: Ctx): Reply {
  const { c, many } = subject(x, text)
  if (many) return which(many, 'is the quote for')
  if (!c) return { text: 'Who is it for? Try “Write a quote for Hugo Lane for a new furnace, $6,400”.' }
  const rest = text.replace(new RegExp(c.name, 'i'), ' '), typeId = findWork(x.w, rest), lead = jobsOf(x, c).find((j) => j.stage === 'lead' && !x.w.quotes.some((q) => q.jobId === j.id))
  const job = lead && (!typeId || lead.typeId === typeId) ? lead : undefined
  if (!typeId && !job) return { text: `What is the quote for ${c.name} for? Say something like “new furnace” or “ductless install”.`, about: c.id, ask: x.w.jobTypes.filter((t) => t.category === 'Installs').slice(0, 3).map((t) => `Quote ${c.name} for a ${t.name.toLowerCase()}`) }
  const type = x.w.jobTypes.find((t) => t.id === (typeId ?? job!.typeId)) ?? x.w.jobTypes[0], value = findMoney(text) ?? (job?.value || type.price), title = job?.title ?? type.name
  const past = x.w.quotes.filter((q) => q.status === 'won' && x.w.jobs.find((j) => j.id === q.jobId)?.typeId === type.id).map((q) => linesTotal(q.lines)).sort((a, b) => a - b)
  return { text: `${findMoney(text) ? 'I used your price.' : `${money(value)} is ${job?.value ? 'the value on their open job' : 'your list price'}.`}${past.length > 4 ? ` Quotes like this that were won ran from ${money(past[Math.floor(past.length * 0.25)])} to ${money(past[Math.floor(past.length * 0.75)])}.` : ''} It is saved as a draft, so you can change it before it goes out.`, proposals: [{ kind: 'quote', customerId: c.id, jobId: job?.id, typeId: type.id, title, lines: splitLines(title, value, x.w.company.labourRate) }], about: c.id }
}
function newJob(text: string, x: Ctx): Reply {
  const many = findCustomers(x.w, text)
  if (many.length > 1) return which(many, 'is the job for')
  const body = text.replace(/^\s*(please\s+)?(add|create|log|make|take|start|open)?\s*(a\s+)?(new\s+)?(job|call|lead)\s*(for)?\s*:?\s*/i, ''), draft = readJob(x.w, x.full, body.length > 5 ? body : text)
  if (!draft.customerId && !draft.newName) return { text: 'Who is it for? Paste the whole message, or start with the customer’s name.' }
  return { text: draft.found.length > 1 ? `I read ${draft.found.join(', ')}. Check it before you add it.` : 'I could not tell what kind of work this is, so check that first.', proposals: [{ kind: 'job', draft }], about: draft.customerId ?? undefined }
}

/* ---------- questions ---------- */
function day(x: Ctx): Reply {
  const steps = planToday(x), all = steps.flatMap((s) => s.proposals)
  if (!steps.length) return { text: 'Nothing needs you right now. Every call has someone, every invoice is out and nothing is late.' }
  return { text: `In this order:\n${steps.map((s) => `- ${s.title}. ${s.why}`).join('\n')}`, proposals: all, ask: ['Who is free this afternoon?', 'What money is coming in?'] }
}
function owes(x: Ctx): Reply {
  const open = x.w.invoices.filter(isUnpaid).sort((a, b) => daysLate(b) - daysLate(a) || a.due!.localeCompare(b.due!)), late = open.filter(isLate)
  if (!open.length) return { text: 'Nobody. Every invoice you have sent is paid.' }
  const total = money(sum(open, (i) => linesTotal(i.lines)))
  return { text: late.length ? `${total} is unpaid, and ${money(sum(late, (i) => linesTotal(i.lines)))} of it is late. ${nameIn(x, late[0].jobId)} is furthest behind at ${daysLate(late[0])} days.` : `${total} is unpaid. None of it is late.`, rows: open.slice(0, 8).map((i) => invRow(x, i)), ask: late.length ? ['Remind everyone who is late', 'What money is coming in?'] : ['What money is coming in?'] }
}
function quotes(x: Ctx): Reply {
  const list = x.w.quotes.filter((q) => q.status === 'sent').sort((a, b) => (winChance(x.w, b)?.percent ?? 0) - (winChance(x.w, a)?.percent ?? 0)), cold = list.filter((q) => isCold(q, x.w.company))
  if (!list.length) return { text: 'No quotes are waiting for an answer.' }
  const likely = sum(list, (q) => (linesTotal(q.lines) * (winChance(x.w, q)?.percent ?? 0)) / 100)
  return { text: `${cap(count(list.length, 'quote'))} worth ${money(sum(list, (q) => linesTotal(q.lines)))} ${isAre(list.length)} out, most likely first. Going by past quotes, about ${money(likely)} of that should land.${cold.length ? ` ${cap(count(cold.length, 'quote'))} ${isAre(cold.length)} going cold.` : ''}`, rows: list.map((q) => quoteRow(x, q)), ask: cold.length ? ['Follow up the cold quotes'] : undefined }
}
function free(text: string, x: Ctx): Reply {
  const date = findDay(text) ?? TODAY, time = findTime(text), minutes = 120, one = findTech(x.full, text)
  if (one) {
    const g = one.active ? findGap(x.full, { id: '', customerId: '' }, minutes, date, one.id, time?.at) : null
    const list = jobsOn(x.full.jobs, date).filter((j) => j.techId === one.id).sort((a, b) => a.start! - b.start!)
    return { text: !one.active ? `${one.name} is off the schedule.` : g ? `Yes. ${firstName(one.name)} is free ${nearDate(date)} from ${clockLong(g.start)}.` : `No. ${firstName(one.name)} has no two-hour gap ${nearDate(date)}.`, rows: list.map((j) => jobRow({ ...x, w: x.full }, j)) }
  }
  const rows = x.full.technicians.filter((t) => t.active).flatMap((t) => { const g = findGap(x.full, { id: '', customerId: '' }, minutes, date, t.id, time?.at); return g ? [{ title: t.name, note: `Free from ${clockLong(g.start)}`, start: g.start, to: `/schedule${date === TODAY ? '' : `?date=${date}`}` }] : [] }).sort((a, b) => a.start - b.start)
  const pending = needsBooking(x.w.jobs)
  return rows.length ? { text: `${cap(count(rows.length, 'technician'))} ${rows.length === 1 ? 'has' : 'have'} a two-hour gap ${nearDate(date)}.`, rows, ask: pending.length ? [`Book ${nameIn(x, pending[0].id)}`] : undefined } : { text: `Nobody has a two-hour gap ${nearDate(date)}${time ? ' that late' : ''}.`, ask: ['Who is free tomorrow?'] }
}
function where(text: string, x: Ctx): Reply | null {
  const t = findTech(x.full, text)
  if (!t) return null
  const s = techStatus(x.full, t.id, clock), rest = jobsOn(x.full.jobs, findDay(text) ?? TODAY).filter((j) => j.techId === t.id).sort((a, b) => a.start! - b.start!)
  return { text: findDay(text) && findDay(text) !== TODAY ? `${firstName(t.name)} has ${count(rest.length, 'job')} ${nearDate(findDay(text)!)}.` : `${firstName(t.name)}: ${s.state === 'onsite' ? 'at ' : ''}${s.state === 'free' ? 'free for the day' : s.text}.`, rows: rest.map((j) => jobRow({ ...x, w: x.full }, j)) }
}
function schedule(text: string, x: Ctx): Reply {
  const date = findDay(text) ?? TODAY, list = jobsOn(x.w.jobs, date).sort((a, b) => a.start! - b.start!), late = list.filter((j) => j.lateBy)
  return { text: list.length ? `${cap(count(list.length, 'job'))} ${nearDate(date)}${late.length ? `, and ${nameIn(x, late[0].id)} is running ${late[0].lateBy} minutes late` : ''}.` : `Nothing is booked ${nearDate(date)}.`, rows: list.map((j) => ({ ...jobRow(x, j), value: firstName(x.full.technicians.find((t) => t.id === j.techId)?.name ?? '') })), ask: needsBooking(x.w.jobs).length ? ['Book the waiting jobs'] : undefined }
}
function stock(text: string, x: Ctx): Reply {
  const hit = findParts(x.full, text)
  if (hit.length && hit.length < 4) return { text: hit.map((p) => `${p.name}: ${onHand(p)} on hand, ${p.stock[WAREHOUSE] ?? 0} in the warehouse and ${inVans(p)} in vans.${isLow(p) ? ` That is low${onOrder(x.full, p.id) ? `, and ${onOrder(x.full, p.id)} are on the way` : ''}.` : ''}`).join('\n'), rows: hit.map((p) => ({ title: p.name, note: x.full.technicians.filter((t) => p.stock[t.id]).map((t) => `${firstName(t.name)} ${p.stock[t.id]}`).join(', ') || 'None in vans', value: `${onHand(p)}`, hot: isLow(p), to: '/stock' })), ask: isLow(hit[0]) && x.can('stock') ? [`Order ${hit[0].name.toLowerCase()}`] : undefined }
  const low = needsOrder(x.full)
  return low.length ? { text: `${cap(count(low.length, 'part'))} ${isAre(low.length)} running low with nothing on order.`, rows: low.map((p) => ({ title: p.name, note: `Reorder at ${p.reorderAt}, from ${p.supplier}`, value: `${onHand(p)}`, hot: true, to: '/stock' })), ask: x.can('stock') ? ['Order the low parts'] : undefined } : { text: 'Every part is above its reorder point, or already on the way.' }
}
function revenue(text: string, x: Ctx): Reply {
  if (!x.can('reports')) return noRole('Revenue figures are')
  const t = plain(text), tech = findTech(x.full, text), month = findMonth(text), r = buildReport(x.w, 24, month), scope = month ? `in ${monthLabel(month)}` : 'in the last two years'
  if (tech || /\b(which|best|top|who) .*(tech|earn|brought|most)|\btechnicians?\b/.test(t)) {
    const rows = r.techs.filter((v) => (tech ? v.tech.id === tech.id : v.jobs)), top = rows[0]
    return top ? { text: `${top.tech.name} brought in ${money(top.total)} from ${count(top.jobs, 'job')} ${scope}.`, rows: rows.map((v) => ({ title: v.tech.name, note: `${v.jobs} ${plural(v.jobs, 'job')}`, value: money(v.total), to: '/reports' })) } : { text: `No paid jobs ${scope}.` }
  }
  if (/\b(year|12 months|annual)\b/.test(t)) { const y = buildReport(x.w, 12, null); return { text: `${money(y.total)} came in over the last 12 months, from ${y.jobs} paid invoices. The average job was ${money(y.jobs ? y.total / y.jobs : 0)}.`, rows: y.cats.map((v) => ({ title: v.name, value: money(v.value), to: '/reports' })) } }
  const id = month ?? monthOf(addMonths(TODAY, -1)), at = buildReport(x.w, 24, id), before = r.months.find((m) => m.id === monthOf(addMonths(`${id}-01`, -1)))?.total ?? 0, now = id === monthOf(TODAY)
  const diff = before ? Math.round(((at.total - before) / before) * 100) : 0
  return { text: `${money(at.total)} came in during ${monthLabel(id)}${now ? ' so far' : before ? `, ${diff === 0 ? 'the same as' : `${Math.abs(diff)}% ${diff > 0 ? 'more' : 'less'} than`} the month before` : ''}. ${at.jobs ? `${at.cats[0].name} made up ${Math.round((at.cats[0].value / Math.max(1, at.total)) * 100)}% of it.` : ''}`, rows: at.cats.filter((v) => v.value).map((v) => ({ title: v.name, value: money(v.value), to: '/reports' })), ask: ['What money is coming in?', 'Which technician brought in the most?'] }
}
function coming(x: Ctx): Reply {
  if (!x.can('reports')) return noRole('Money forecasts are')
  const f = forecast(x.w)
  if (!f.basis) return { text: 'There are no paid invoices to learn from yet, so I cannot estimate this.' }
  return { text: `About ${money(f.total)} should arrive in the next four weeks, out of ${money(f.owed)} billed or ready to bill. That comes from how long your last ${f.basis.toLocaleString('en-US')} paid invoices took. Open quotes could add about ${money(f.quotes)} in new work. It is an estimate.`, rows: f.weeks.map((v) => ({ title: cap(v.label), value: money(v.total), to: '/reports' })), ask: ['Who owes us money?', 'Which quotes will we win?'] }
}
function aging(x: Ctx): Reply {
  const list = buildReport(x.w, 12, null).aging
  return list.length ? { text: `${cap(count(list.length, 'machine'))} ${isAre(list.length)} past usual life with no quote out. The oldest are first.`, rows: list.slice(0, 6).map((a) => ({ title: a.customer.name, note: `${a.equipment.type}, ${a.equipment.model}`, value: `${a.age} years`, hot: true, to: `/customers/${a.customer.id}` })), ask: [`Write a quote for ${list[0].customer.name} for a new ${list[0].equipment.type.toLowerCase()}`] } : { text: 'No equipment on record is past its usual life without a quote.' }
}
function visits(x: Ctx): Reply {
  const due = x.w.customers.filter((c) => visitDueIn(c) <= 30).sort((a, b) => a.nextVisit!.localeCompare(b.nextVisit!))
  return due.length ? { text: `${cap(count(due.length, 'plan visit'))} due in the next 30 days.`, rows: due.slice(0, 8).map((c) => ({ title: c.name, note: visitDueIn(c) < 0 ? `${-visitDueIn(c)} ${plural(-visitDueIn(c), 'day')} overdue` : `Due ${nearDate(c.nextVisit!)}`, hot: visitDueIn(c) < 0, to: `/customers/${c.id}` })), ask: ['Book the plan visits'] } : { text: 'No plan visits are due in the next 30 days.' }
}
function approvals(x: Ctx): Reply {
  const list = waitingRequests(x.w)
  return list.length ? { text: `${cap(count(list.length, 'request'))} ${list.length === 1 ? 'needs' : 'need'} a decision. ${x.can('approve') ? 'I leave these to you, so open one to read it first.' : 'Someone who can approve has to answer.'}`, rows: list.map((r) => ({ title: r.name, note: `${r.id}, asked by ${r.review.by}`, value: money(r.total), to: `/approvals/${r.id}` })) } : { text: 'Nothing is waiting for a decision.' }
}
function about(c: Customer, x: Ctx): Reply {
  const s = customerSummary(x.w, c), open = pipelineJobs(jobsOf(x, c)), note = c.notes.at(-1)
  return { text: `${c.name}. ${s.text}${note ? `\nLast note, from ${note.by}: “${note.text}”` : ''}`, rows: [{ title: 'Open their page', note: [c.address, c.phone].filter(Boolean).join(', '), to: `/customers/${c.id}` }, ...open.map((j) => ({ ...jobRow(x, j), title: j.title, note: stageLabel(j.stage) }))], ask: s.next ? [s.next.ask] : undefined, about: c.id }
}
function record(text: string, x: Ctx): Reply | null {
  const q = findNumber(text, 'quote'), quote = q && x.w.quotes.find((v) => v.number === q)
  if (quote) { const ch = winChance(x.w, quote); return { text: `${q} is ${money(linesTotal(quote.lines))} for ${nameIn(x, quote.jobId)}.${ch ? ` About ${ch.percent}% likely to be won. ${ch.why}` : ''}`, rows: [quoteRow(x, quote)], ask: quote.status === 'sent' ? [`Follow up ${q}`] : undefined, about: jobMap(x.w.jobs).get(quote.jobId)?.customerId } }
  const o = findNumber(text, 'order'), po = o && x.full.orders.find((v) => v.number === o)
  if (po) return { text: `${o} is with ${po.supplier}, ${po.status === 'ordered' ? `due ${nearDate(po.expected!)}` : po.status}. ${money(sum(po.lines, (l) => l.qty * l.cost))} in all.`, rows: [{ title: po.supplier, note: po.number, to: '/stock/orders' }] }
  const n = findNumber(text, 'invoice'), inv = n && x.w.invoices.find((v) => v.number === n)
  if (inv) return { text: `Invoice ${n} is ${money(linesTotal(inv.lines))} for ${nameIn(x, inv.jobId)}. ${inv.paid ? `Paid ${shortDate(inv.paid)}.` : !inv.sent ? 'It has not been sent.' : isLate(inv) ? `It is ${daysLate(inv)} ${plural(daysLate(inv), 'day')} late.` : `It is due ${nearDate(inv.due!)}.`}`, rows: [invRow(x, inv)], ask: isUnpaid(inv) ? [`Remind ${n}`] : undefined, about: jobMap(x.w.jobs).get(inv.jobId)?.customerId }
  return null
}

function paid(x: Ctx): Reply {
  const list = x.w.invoices.filter((i) => i.paid).sort((a, b) => b.paid!.localeCompare(a.paid!)).slice(0, 6)
  return list.length ? { text: `The last payment came ${nearDate(list[0].paid!)}, from ${nameIn(x, list[0].jobId)}.`, rows: list.map((i) => invRow(x, i)), ask: ['Who owes us money?'] } : { text: 'No invoices have been paid yet.' }
}
function howMany(text: string, x: Ctx): Reply | null {
  const t = plain(text)
  if (/\b(customers|clients|members)\b/.test(t)) { const n = x.w.customers.filter((c) => c.planId).length; return { text: `${x.w.customers.length} customers, and ${n} of them are on a service plan.`, rows: [{ title: 'Customers', value: `${x.w.customers.length}`, to: '/customers' }, { title: 'On a plan', value: `${n}`, to: '/plans' }] } }
  if (/\b(open )?jobs\b/.test(t) && !findDay(text)) { const l = pipelineJobs(x.w.jobs); return { text: `${l.length} open jobs worth ${money(sum(l, (j) => j.value))}.`, rows: [{ title: 'Pipeline', value: `${l.length}`, to: '/pipeline' }] } }
  return null
}

export const STARTERS = ['Plan my day', 'Who owes us money?', 'Who is free this afternoon?', 'What money is coming in?']
const LOST: Reply = { text: 'I did not follow that. I can look up customers, money, quotes, the schedule and parts, and prepare bookings, reminders, orders, jobs and draft quotes for you to approve.', ask: STARTERS }

type Rule = [RegExp, (text: string, x: Ctx) => Reply | null]
/* First match wins, so the order runs from the clearest wording to the loosest. */
const RULES: Rule[] = [
  [/^(thanks|thank you|great|ok|okay|perfect|cheers)\b[^a-z]*$/, () => ({ text: 'Any time.' })],
  [/\b(delete|remove|cancel|erase)\b/, (t, x) => { const { c } = subject(x, t); return { text: 'I do not cancel or delete anything. Open the record and use its menu, so you can see what goes with it.', rows: c ? [custRow(c)] : undefined, about: c?.id } }],
  [/^how many\b/, howMany],
  [/^(who|which|what|any).*\bpaid\b/, (_, x) => paid(x)],
  [/^(who|which).*\b(call|ring|phone|contact)\b/, (_, x) => owes(x)],
  [/^(hi|hello|hey|help|what can you do)\b[^a-z]*$/, () => ({ text: 'Ask about customers, money, quotes, the schedule or parts. I can also prepare bookings, reminders, orders, jobs and draft quotes. Nothing changes until you approve it.', ask: STARTERS })],
  [/\b(plan|start|organi[sz]e|prioriti[sz]e|run)\b.*\b(my |the |our )?(day|today|morning)\b|\bwhat (should|do|can) (i|we) (do|need to do|start|work on)|\bwhats? (next|first|urgent|important)\b|\bto ?do\b/, (_, x) => day(x)],
  [/\b(mark|record|set)\b.*\bpaid\b|\bhas paid\b|\bjust paid\b/, markPaid],
  [/\b(remind|reminders?|nudge|chase)\b(?!.*\bquotes?\b)/, remind],
  [/\b(follow(ing)? ?up|check in (with|on)|chase|nudge)\b/, followUp],
  [/\b(send|bill)\b.*\binvoices?\b|\b(invoice|bill) (?!\d)\w+/, (t, x) => (/\bwho|which|how\b/.test(plain(t)) ? null : sendInvoice(t, x))],
  [/\b(write|draft|create|make|prepare|start|new|give|send|do|add)\b.*\b(quote|estimate)\b|^(quote|estimate)\s+(?!q-?\d)[a-z]/, (t, x) => (findNumber(t, 'quote') ? null : writeQuote(t, x))],
  [/\b(new|add|create|log|take)\b.{0,12}\b(job|call|lead)\b|\b(called|rang|phoned|emailed|texted)\b|\bthis is\b.*\b(furnace|heat|boiler|ac|thermostat|water)\b/, newJob],
  [/\b(order|reorder|restock|buy)\b/, (t, x) => (findNumber(t, 'order') ? null : order(t, x))],
  [/\b(book|assign|dispatch|schedule|reschedule|move|send|put)\b(?!ed)/, (t, x) => (/^(what|whats|show|how|who|is|when)\b/.test(plain(t)) || /\b(the|todays|tomorrows|our) schedule\b/.test(plain(t)) ? null : book(t, x))],
  [/\b(free|available|availability|gaps?|open slots?|has time|spare)\b/, free],
  [/\b(forecast|coming in|expected?|cash ?flow|get paid|next (month|few weeks|four weeks))\b/, (_, x) => coming(x)],
  [/\b(owes?|owed|owing|late|overdue|unpaid|outstanding|past due|debt)\b/, (t, x) => { const { c } = subject(x, t); return c ? about(c, x) : /\bvisits?\b/.test(plain(t)) ? visits(x) : /\b(jobs?|running|technicians?)\b/.test(plain(t)) ? schedule(t, x) : owes(x) }],
  [/\b(aging|ageing|old(est)? (equipment|units?|machines?|furnaces?)|worn|replac(e|ing|ement)|past (its|their) life)\b/, (t, x) => (findCustomers(x.w, t).length ? null : aging(x))],
  [/\b(approvals?|requests?|decisions?|decide)\b/, (_, x) => approvals(x)],
  [/\b(plan visits?|visits? (are )?due|service due|maintenance due)\b/, (_, x) => visits(x)],
  [/\b(quotes?|estimates?|win|cold|likely|pipeline)\b/, (t, x) => record(t, x) ?? (findCustomers(x.w, t).length === 1 ? null : quotes(x))],
  [/\b(stock|parts?|inventory|low|on hand|how many)\b/, (t, x) => stock(t, x)],
  [/\b(revenue|made|make|earn(ed|ings)?|income|sales|came in|money|turnover|brought in|average job|best technician|top technician)\b/, revenue],
  [/\b(where|status|whereabouts|doing)\b/, where],
  [/\b(schedule|jobs?|booked|calendar|diary|today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday)\b/, (t, x) => where(t, x) ?? (findCustomers(x.w, t).length === 1 ? null : schedule(t, x))],
]

export function answer(text: string, x: Ctx): Reply {
  const t = plain(text)
  if (!t) return LOST
  /* A long message with no question in it is almost always something a customer wrote. */
  if (text.trim().length > 140 && !/\?\s*$/.test(text)) { const r = newJob(text, x); if (r.proposals) return r }
  for (const [test, run] of RULES) if (test.test(t)) { const r = run(text, x); if (r) return r }
  const known = record(text, x)
  if (known) return known
  const { c, many } = subject(x, text)
  if (c) return about(c, x)
  if (many) return which(many, 'did you mean')
  const part = findParts(x.full, text)
  if (part.length && part.length < 4) return stock(text, x)
  return where(text, x) ?? LOST
}
