import type { BuildingKind, Customer, Equipment, EquipmentType, Invoice, Job, JobType, Line, LogEntry, Quote, Stage, Workspace } from './types'
import { company, jobTypes, plans, technicians } from './config'
import { withOffice } from './seed-office'
import { TODAY, addDays, addMonths, weekday } from '@/lib/dates'

/* Deterministic so counts, links and totals are identical on every reset. */
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const typeOf = new Map<string, JobType>(jobTypes.map((t) => [t.id, t]))
const slug = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

const SHOPS = new Set(['Harlow Dental', 'Cedar Court', 'Corner Pharmacy', 'Stone Yoga', 'Marsh & Sons Auto', 'Beacon Church', 'Lakeview Gym', 'Pine Street Dental', 'Bluebird Café', 'Maple School', 'Oakline Bakery'])
const TALL = new Set(['Fern Street Clinic', 'Juniper Hotel', 'Elm House'])

const NAMED = [
  'Harlow Dental', 'Priya Raman', 'Cedar Court', 'Corner Pharmacy', 'Alex Dixon', 'Robin Lane', 'Fern Street Clinic',
  'Aldo Ferri', 'Amara Brandt', 'Amara Fischer', 'Amara Petrov', 'Ruth Adams', 'Hugo Lane', 'Stone Yoga', 'Mina Patel',
  'Felix Moore', 'Marsh & Sons Auto', 'Grace Okafor', 'Liam Novak', 'Rosa Klein', 'Beacon Church', 'Elm House',
  'Ivy Carter', 'Sam Wright', 'Lakeview Gym', 'Juniper Hotel', 'Paul Stein', 'Kate Doyle', 'Pine Street Dental',
  'Omar Haddad', 'Bluebird Café', 'Nina Cooper', 'Theo Grant', 'Owen Clarke', 'Maple School', 'Oakline Bakery',
  'Tom Becker', 'Rosie Tran', 'Caleb Osei', 'Tessa Hughes',
]
const FIRST = ['Anna', 'Ben', 'Carla', 'Daniel', 'Elena', 'Frank', 'Gita', 'Hannah', 'Isaac', 'Julia', 'Kofi', 'Lena', 'Mateo', 'Nadia', 'Oscar', 'Paula', 'Quinn', 'Rafael', 'Sofia', 'Tariq', 'Uma', 'Victor', 'Wendy', 'Yusuf', 'Zoe']
const LAST = ['Abbott', 'Bauer', 'Castillo', 'Duffy', 'Eriksen', 'Fontaine', 'Gupta', 'Holm', 'Ibarra', 'Jensen', 'Kowalski', 'Lindgren', 'Mendes', 'Nakamura', 'Olsen', 'Park', 'Quigley', 'Rossi', 'Santos', 'Thorne', 'Underhill', 'Vasquez', 'Whitman', 'Yates']
const PLACES = ['Hollis Bakery', 'Union Street Books', 'Carver Laundry', 'Northside Vet', 'Grain Belt Offices', 'Foxglove Florist', 'Mill City Print', 'Tamarack Suites', 'Prairie Credit Union', 'Lyndale Hardware', 'St. Anne Hall', 'Kingfield Daycare']
const STREETS = ['Alder Street', 'Birch Avenue', 'Colfax Avenue', 'Dupont Avenue', 'Emerson Street', 'Fremont Avenue', 'Garfield Street', 'Harriet Avenue', 'Irving Street', 'James Avenue', 'Knox Avenue', 'Linden Hills Road']
const ACCESS = ['Front door, ring once', 'Side gate, code 2290', 'Key under the planter', 'Call ten minutes ahead', 'Park in the alley', 'Dog in the yard', 'Basement door at the back', 'Reception has the key']

const MODELS: Record<EquipmentType, string[]> = {
  'Gas furnace': ['Halden G80', 'Norrland 96V', 'Corvane F2'],
  Boiler: ['Weston B110', 'Halden Combi 30'],
  'Heat pump': ['Norrland Arc 3', 'Corvane HP24'],
  'Air conditioner': ['Corvane AC3', 'Halden Breeze 16'],
  'Water heater': ['Weston 50', 'Weston 75'],
  Thermostat: ['Loop T2', 'Loop T1'],
  'Rooftop unit': ['Norrland RTU-7', 'Corvane RT10'],
  'Exhaust fan': ['Aeron 12', 'Aeron 18'],
}

/** Splits a price into parts and labour that always add up to the total. */
export function splitLines(title: string, total: number, rate = company.labourRate): Line[] {
  const hours = Math.max(1, Math.round((total * (total > 2500 ? 0.3 : 0.5)) / rate))
  const labour = Math.min(total, hours * rate)
  if (total - labour < 20) return [{ id: 'l1', label: title, amount: total }]
  return [
    { id: 'l1', label: total > 2500 ? 'Equipment and parts' : 'Parts', amount: total - labour },
    { id: 'l2', label: 'Labor', detail: `${hours} ${hours === 1 ? 'hour' : 'hours'}`, amount: labour },
  ]
}

export function createWorkspace(): Workspace {
  const rand = rng(1041)
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)]
  const int = (a: number, b: number) => a + Math.floor(rand() * (b - a + 1))

  const customers: Customer[] = []
  const jobs: Job[] = []
  const quotes: Quote[] = []
  const invoices: Invoice[] = []

  const equip = (id: string, list: [EquipmentType, string][]): Equipment[] =>
    list.map(([type, installed], i) => ({ id: `${id}-e${i + 1}`, type, installed, model: pick(MODELS[type]) }))
  const ago = (min: number, max: number) => `${2027 - int(min, max) - 1}-${String(int(2, 12)).padStart(2, '0')}`

  function addCustomer(name: string, kind: BuildingKind, i: number) {
    const id = slug(name)
    const list: [EquipmentType, string][] =
      kind === 'house'
        ? [[rand() < 0.68 ? 'Gas furnace' : rand() < 0.5 ? 'Boiler' : 'Heat pump', ago(1, 17)], ['Air conditioner', ago(1, 12)], ['Water heater', ago(1, 13)], ['Thermostat', ago(0, 8)]]
        : [['Rooftop unit', ago(2, 17)], ['Exhaust fan', ago(2, 14)], ['Boiler', ago(3, 19)], ['Thermostat', ago(0, 8)]]
    if (kind === 'house' && list[0][0] === 'Heat pump') list.splice(1, 1)
    customers.push({
      id, name, kind, branchId: '',
      phone: `(612) 555-0${String(200 + i).padStart(3, '0')}`,
      email: kind === 'house' ? `${slug(name).replace(/-/g, '.')}@example.com` : `office@${slug(name)}.example`,
      address: `${int(12, 980)} ${pick(STREETS)}`,
      access: pick(ACCESS),
      since: `${int(2018, 2025)}-${String(int(1, 12)).padStart(2, '0')}`,
      planId: null, nextVisit: null,
      equipment: equip(id, list), notes: [],
    })
  }

  NAMED.forEach((n, i) => addCustomer(n, TALL.has(n) ? 'tall' : SHOPS.has(n) ? 'shop' : 'house', i))
  const used = new Set(NAMED)
  PLACES.forEach((n, i) => { used.add(n); addCustomer(n, i % 4 === 0 ? 'tall' : 'shop', 40 + i) })
  while (customers.length < 142) {
    const n = `${pick(FIRST)} ${pick(LAST)}`
    if (used.has(n)) continue
    used.add(n)
    addCustomer(n, 'house', customers.length)
  }
  const byName = new Map(customers.map((c) => [c.name, c]))
  const cust = (n: string) => byName.get(n)!

  const priya = cust('Priya Raman')
  Object.assign(priya, { phone: '(612) 555-0148', address: '48 Alder Street', access: 'Side gate, dog in the yard' })
  priya.equipment = equip(priya.id, [['Gas furnace', '2012-10'], ['Air conditioner', '2020-05'], ['Water heater', '2015-03'], ['Thermostat', '2024-06']])
  priya.notes = [{ id: 'n1', at: '2026-12-22', by: 'Marcus Reid', text: 'Heat exchanger is showing wear. Worth quoting a new furnace before next winter.' }]
  cust('Ruth Adams').notes = [{ id: 'n1', at: TODAY, by: 'Nora Ellis', text: 'Called at 8:05. Furnace clicks but will not light.' }]

  let jobNo = 0
  let quoteNo = 300
  function addJob(name: string, typeId: string, title: string, stage: Stage, value: number, extra: Partial<Job> = {}) {
    const type = typeOf.get(typeId)!
    const finished = stage === 'toinvoice' || stage === 'invoiced' || stage === 'paid'
    const job: Job = {
      id: `J${1000 + ++jobNo}`, customerId: cust(name).id, typeId, title, stage, value,
      techId: null, date: null, start: null, end: null, created: addDays(TODAY, -int(1, 9)),
      checklist: type.checklist.map((label, i) => ({ id: `c${i}`, label, done: finished })),
      notes: [], log: [], ...extra,
    }
    jobs.push(job)
    return job
  }
  const log = (job: Job, at: string, text: string) => {
    const e: LogEntry = { id: `g${job.log.length + 1}`, at, text }
    job.log.push(e)
  }

  /* New leads */
  const ruth = addJob('Ruth Adams', 'noheat', 'No heat', 'lead', 420, { urgent: true, created: TODAY, calledAt: '8:05' })
  log(ruth, TODAY, 'Called in at 8:05')
  const leads: [string, string, string, number, number][] = [
    ['Hugo Lane', 'ac', 'New air conditioner', 6800, 1], ['Stone Yoga', 'ductless', 'Ductless for studio two', 4900, 2],
    ['Mina Patel', 'survey', 'Heat loss survey', 250, 2], ['Felix Moore', 'part', 'Noisy blower', 288, 3],
  ]
  for (const [n, t, title, v, d] of leads) log(addJob(n, t, title, 'lead', v, { created: addDays(TODAY, -d) }), addDays(TODAY, -d), 'Enquiry came in')

  /* Open quotes */
  const open: [string, string, string, number, string, string][] = [
    ['Marsh & Sons Auto', 'heater', 'Two unit heaters', 7850, '2027-01-04', '2027-01-08'],
    ['Grace Okafor', 'furnace', 'Furnace and heat pump', 11400, '2026-12-30', '2027-01-05'],
    ['Liam Novak', 'waterheater', 'New water heater', 1620, '2027-01-03', '2027-01-07'],
    ['Rosa Klein', 'ductless', 'Ductless, three rooms', 9800, '2027-01-08', '2027-01-12'],
    ['Beacon Church', 'boiler', 'Boiler replacement parts', 4350, '2027-01-11', '2027-01-11'],
    ['Elm House', 'rooftop', 'Rooftop fan motors', 3450, '2027-01-13', '2027-01-13'],
  ]
  for (const [n, t, title, v, sent, last] of open) {
    const j = addJob(n, t, title, 'quoted', v, { created: addDays(sent, -2) })
    const number = `Q-${++quoteNo + 100}`
    const lines = title === 'Two unit heaters'
      ? [{ id: 'l1', label: 'Unit heaters', detail: '2 units', amount: 5100 }, { id: 'l2', label: 'Gas line and venting', amount: 1010 }, { id: 'l3', label: 'Labor', detail: '12 hours', amount: 1740 }]
      : splitLines(title, v)
    quotes.push({ number, jobId: j.id, lines, status: 'sent', sent, lastContact: last })
    log(j, addDays(sent, -2), 'Enquiry came in')
    log(j, sent, `Quote ${number} sent`)
    if (last !== sent) log(j, last, 'Quote opened')
  }

  /* Booked work */
  const booked: [string, string, string, number, string, string, number, number, Partial<Job>?][] = [
    ['Ivy Carter', 'humidifier', 'Humidifier repair', 310, 'joel', TODAY, 600, 720, { lateBy: 40, enRoute: true }],
    ['Sam Wright', 'ducts', 'Duct inspection', 260, 'ana', TODAY, 750, 870],
    ['Lakeview Gym', 'rooftop', 'Rooftop unit', 1480, 'marcus', TODAY, 780, 900],
    ['Juniper Hotel', 'filters', 'Filters, 12 units', 720, 'dana', TODAY, 810, 990],
    ['Paul Stein', 'thermostat', 'Thermostat swap', 340, 'joel', TODAY, 840, 960],
    ['Aldo Ferri', 'furnace', 'Furnace and coil', 9200, 'marcus', '2027-01-19', 480, 960],
    ['Kate Doyle', 'tuneup', 'Furnace tune-up', 189, 'ana', '2027-01-15', 540, 660],
    ['Pine Street Dental', 'rooftop', 'Rooftop unit repair', 1450, 'joel', '2027-01-15', 600, 780],
    ['Omar Haddad', 'part', 'Inducer motor', 480, 'dana', '2027-01-18', 510, 630],
  ]
  for (const [n, t, title, v, techId, date, start, end, extra] of booked) {
    const j = addJob(n, t, title, 'scheduled', v, { techId, date, start, end, ...extra })
    log(j, j.created, 'Job booked')
  }

  const onsite: [string, string, string, number, string, number, number, number][] = [
    ['Bluebird Café', 'ductless', 'Ductless install', 6200, 'ana', 510, 720, 3],
    ['Nina Cooper', 'tuneup', 'Furnace tune-up', 189, 'marcus', 600, 720, 2],
    ['Theo Grant', 'boiler', 'Boiler flush', 540, 'dana', 540, 690, 3],
  ]
  for (const [n, t, title, v, techId, start, end, done] of onsite) {
    const j = addJob(n, t, title, 'onsite', v, { techId, date: TODAY, start, end })
    j.checklist.forEach((c, i) => { c.done = i < done })
    log(j, j.created, 'Job booked')
    log(j, TODAY, 'Technician arrived')
  }

  /* Finished today, invoice drafted */
  const finished: [string, string, string, number, string, number, string][] = [
    ['Owen Clarke', 'noheat', 'No heat', 385, 'marcus', 465, '1074'],
    ['Maple School', 'filters', 'Filters and belts', 640, 'joel', 450, '1075'],
  ]
  for (const [n, t, title, v, techId, start, number] of finished) {
    const j = addJob(n, t, title, 'toinvoice', v, { techId, date: TODAY, start, end: 570, doneAt: 570 })
    log(j, TODAY, 'Finished at 9:30')
    invoices.push({ number, jobId: j.id, lines: splitLines(title, v), sent: null, due: null, paid: null, lastContact: null })
  }

  /* Unpaid invoices */
  const unpaid: [string, string, string, number, string, string, string | null][] = [
    ['Harlow Dental', 'rooftop', 'Rooftop unit repair', 3480, '1041', '2026-12-10', '2027-01-04'],
    ['Priya Raman', 'part', 'Blower motor', 864, '1046', '2026-12-22', null],
    ['Cedar Court', 'boiler', 'Boiler service', 2150, '1048', '2026-12-27', null],
    ['Oakline Bakery', 'part', 'Condenser fan', 1290, '1052', '2027-01-03', null],
    ['Tom Becker', 'furnace', 'New furnace', 5640, '1055', '2027-01-09', null],
    ['Rosie Tran', 'tuneup', 'Furnace tune-up', 189, '1067', '2027-01-13', null],
  ]
  unpaid.forEach(([n, t, title, v, number, sent, reminded], i) => {
    const date = addDays(sent, weekday(addDays(sent, -1)) === 0 ? -2 : -1)
    const j = addJob(n, t, title, 'invoiced', v, { techId: technicians[i % 4].id, date, start: 540, end: 660, doneAt: 660, created: addDays(sent, -6) })
    log(j, sent, 'Invoice sent')
    if (reminded) { log(j, reminded, 'Reminder sent'); log(j, addDays(reminded, 2), 'Reminder opened') }
    invoices.push({
      number, jobId: j.id, sent, due: addDays(sent, company.termsDays), paid: null, lastContact: reminded,
      lines: number === '1041'
        ? [{ id: 'l1', label: 'Compressor', amount: 1985 }, { id: 'l2', label: 'Labor', detail: '8 hours', amount: 1160 }, { id: 'l3', label: 'Refrigerant', detail: '5 lb', amount: 335 }]
        : splitLines(title, v),
    })
  })

  /* Service plans */
  const due: [string, string, string][] = [
    ['Corner Pharmacy', 'quarterly', '2027-01-02'], ['Alex Dixon', 'annual', '2027-01-09'],
    ['Robin Lane', 'twice', '2027-01-18'], ['Fern Street Clinic', 'quarterly', '2027-01-20'],
  ]
  for (const [n, planId, nextVisit] of due) Object.assign(cust(n), { planId, nextVisit })
  Object.assign(priya, { planId: 'twice', nextVisit: '2027-04-12' })
  customers.forEach((c, i) => {
    if (c.planId || rand() > 0.3) return
    c.planId = c.kind === 'house' ? (rand() < 0.45 ? 'annual' : 'twice') : 'quarterly'
    c.nextVisit = addDays(TODAY, 12 + ((i * 37) % (c.planId === 'annual' ? 330 : c.planId === 'twice' ? 170 : 78)))
  })

  /* Paid history: two years of work behind every report */
  type Past = { name: string; typeId: string; title: string; value: number; date: string }
  const past: Past[] = [
    { name: 'Priya Raman', typeId: 'tuneup', title: 'Furnace tune-up', value: 189, date: '2026-10-14' },
    { name: 'Priya Raman', typeId: 'accheck', title: 'Air conditioner check', value: 189, date: '2026-04-21' },
    { name: 'Priya Raman', typeId: 'part', title: 'New capacitor', value: 240, date: '2025-08-06' },
    { name: 'Priya Raman', typeId: 'thermostat', title: 'New thermostat', value: 310, date: '2024-06-18' },
  ]
  const winter = ['noheat', 'part', 'tuneup', 'humidifier', 'boiler', 'furnace', 'thermostat', 'waterheater']
  const summer = ['nocool', 'accheck', 'part', 'ac', 'ductless', 'ducts', 'waterheater', 'accheck']
  const trade = ['rooftop', 'filters', 'boiler', 'filters', 'heater', 'ducts', 'ductless', 'part']
  for (const c of customers) {
    if (c === priya) continue
    for (let k = int(4, 11); k > 0; k--) {
      let date = addDays(TODAY, -int(1, 730))
      const wd = weekday(date)
      if (wd === 0) date = addDays(date, -1)
      const m = Number(date.slice(5, 7))
      let typeId = c.kind !== 'house' ? pick(trade) : pick(m >= 5 && m <= 9 ? summer : winter)
      const big = typeOf.get(typeId)!.price > 3000
      if (big && rand() < 0.35) typeId = c.kind === 'house' ? 'part' : 'filters'
      const t = typeOf.get(typeId)!
      const fixed = t.price < 200
      const value = fixed ? t.price : Math.round((t.price * (0.75 + rand() * 0.65)) / 5) * 5
      past.push({ name: c.name, typeId, title: t.name, value, date })
    }
  }
  past.sort((a, b) => a.date.localeCompare(b.date))
  /* The next free minute for each technician and day, starting from work already booked. */
  const slots = new Map<string, number>()
  for (const j of jobs) if (j.techId && j.date) slots.set(j.techId + j.date, Math.max(slots.get(j.techId + j.date) ?? 0, j.end! + 30))
  let old = 1040 - past.length
  let wonNo = 100
  past.forEach((p, i) => {
    const type = typeOf.get(p.typeId)!
    const len = Math.min(type.minutes, 480)
    let techId = ''
    let start = 480
    while (!techId) {
      for (let k = 0; k < 4 && !techId; k++) {
        const id = technicians[(i + k) % 4].id
        const at = slots.get(id + p.date) ?? 480
        if (at + len <= 1020) { techId = id; start = at }
      }
      if (!techId) p.date = addDays(p.date, weekday(p.date) === 1 ? -2 : -1)
    }
    slots.set(techId + p.date, start + len + 30)
    const sent = addDays(p.date, i % 3)
    const paidOn = addDays(sent, 2 + Math.floor(rand() * rand() * 34))
    const paid = paidOn > TODAY ? TODAY : paidOn
    const sentOn = sent > TODAY ? TODAY : sent
    const j = addJob(p.name, p.typeId, p.title, 'paid', p.value, {
      techId, date: p.date, start, end: start + len, doneAt: start + len, created: addDays(p.date, -int(1, 12)), checklist: [],
    })
    log(j, sentOn, 'Invoice sent')
    log(j, paid, 'Paid')
    invoices.push({ number: String(old++), jobId: j.id, lines: splitLines(p.title, p.value), sent: sentOn, due: addDays(sentOn, company.termsDays), paid, lastContact: null })
    if (p.value > 1500 && p.date > '2026-02-01') {
      const at = addDays(p.date, -int(8, 20))
      quotes.push({ number: `Q-${++wonNo + 100}`, jobId: j.id, lines: splitLines(p.title, p.value), status: 'won', sent: at, lastContact: at, decided: addDays(at, int(1, 7)), signedBy: p.name })
    }
  })

  /* Quotes that went elsewhere */
  const lostTo = ['Went with another company', 'Price', 'Putting it off until spring', 'Selling the house', 'No reply']
  for (let i = 0; i < 58; i++) {
    let c = customers[(i * 29 + 47) % customers.length]
    if (c === priya) c = customers[50]
    const typeId = pick(c.kind === 'house' ? ['furnace', 'ac', 'ductless', 'waterheater'] : ['heater', 'rooftop', 'ductless'])
    const t = typeOf.get(typeId)!
    const value = Math.round((t.price * (0.9 + rand() * 0.7)) / 10) * 10
    const sent = addDays(TODAY, -int(12, 340))
    const j = addJob(c.name, typeId, t.name, 'lost', value, { created: addDays(sent, -3), checklist: [] })
    const decided = addDays(sent, int(3, 11))
    log(j, sent, 'Quote sent')
    log(j, decided, `Lost: ${pick(lostTo).toLowerCase()}`)
    quotes.push({ number: `Q-${200 + wonNo + 1 + i}`, jobId: j.id, lines: splitLines(t.name, value), status: 'lost', sent, lastContact: sent, decided })
  }

  /* A visit within the year moves the plan forward from the last one. */
  for (const c of customers) if (c.planId === 'annual' && c.nextVisit! < TODAY && c.name !== 'Alex Dixon') c.nextVisit = addMonths(TODAY, 6)

  return withOffice(structuredClone({ company, customers, jobs, quotes, invoices, technicians, jobTypes, plans }))
}
