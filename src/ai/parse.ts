import type { Customer, Part, Technician, Workspace } from '@/data/types'
import { TODAY, addDays, addMonths, monthOf, monthName, weekday } from '@/lib/dates'

/* Small, predictable readers for the words people use about customers, days, times and work. */

export const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’'`]/g, '').replace(/[^a-z0-9$.,:&+@#-]+/g, ' ').replace(/\s+/g, ' ').trim()
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const hasWord = (text: string, word: string) => new RegExp(`(^|[^a-z0-9])${escape(word)}(?![a-z0-9])`).test(text)

/* Words that are part of many names, or that people use for other things. */
const COMMON = new Set('the and sons auto shop street st avenue road lane corner clinic house church hotel school gym dental bakery yoga cafe pharmacy park grant stone price order late today new office company center centre club studio market group'.split(' '))
const nameWords = new WeakMap<Customer[], { c: Customer; full: string; words: string[] }[]>()
const names = (list: Customer[]) => {
  let r = nameWords.get(list)
  if (!r) nameWords.set(list, (r = list.map((c) => { const full = plain(c.name); return { c, full, words: full.split(/[^a-z0-9]+/).filter((x) => x.length > 2 && !COMMON.has(x)) } })))
  return r
}

/** Customers the text names. A whole name wins; otherwise the best match on single words, which can be more than one person. */
export function findCustomers(w: Workspace, text: string): Customer[] {
  const t = plain(text), all = names(w.customers)
  const whole = all.filter((x) => hasWord(t, x.full))
  if (whole.length) return whole.filter((x) => !whole.some((y) => y !== x && y.full.length > x.full.length && y.full.includes(x.full))).map((x) => x.c)
  const phone = t.replace(/\D/g, '')
  if (phone.length >= 10) { const hit = w.customers.filter((c) => { const p = c.phone.replace(/\D/g, ''); return p.length >= 7 && phone.includes(p.slice(-10)) }); if (hit.length) return hit }
  const scored = all.map((x) => ({ c: x.c, n: x.words.filter((v) => hasWord(t, v) || hasWord(t, `${v}s`)).length })).filter((x) => x.n)
  const best = Math.max(0, ...scored.map((x) => x.n))
  return scored.filter((x) => x.n === best).map((x) => x.c)
}
export const findTech = (w: Workspace, text: string): Technician | undefined => {
  const t = plain(text)
  return w.technicians.find((x) => hasWord(t, plain(x.name))) ?? w.technicians.find((x) => { const f = plain(x.name).split(' ')[0]; return hasWord(t, f) || hasWord(t, `${f}s`) })
}
export const findParts = (w: Workspace, text: string): Part[] => {
  const t = plain(text)
  const score = (p: Part) => { if (hasWord(t, plain(p.sku))) return 9; const words = plain(p.name).split(/[^a-z0-9]+/).filter((x) => x.length > 3 || /^[a-z]\d/.test(x)); return words.filter((x) => hasWord(t, x) || hasWord(t, `${x}s`)).length / Math.max(1, words.length) }
  const all = w.parts.map((p) => ({ p, s: score(p) })).filter((x) => x.s >= 0.34), best = Math.max(0, ...all.map((x) => x.s))
  return all.filter((x) => x.s === best).map((x) => x.p)
}
export const findNumber = (text: string, kind: 'quote' | 'invoice' | 'order') => {
  const m = kind === 'quote' ? /\bq-?\s?(\d{3,5})\b/i.exec(text) : kind === 'order' ? /\bpo-?\s?(\d{3,5})\b/i.exec(text) : /(?:^|[^\d$,.-])(\d{4})(?![\d,-]|\.\d)/.exec(text.replace(/\bq-?\d+|\bpo-?\d+/gi, ' '))
  return m ? (kind === 'quote' ? `Q-${m[1]}` : kind === 'order' ? `PO-${m[1]}` : m[1]) : null
}
export const findMoney = (text: string) => { const m = /\$\s?([\d,]+(?:\.\d+)?)\s?(k\b)?/i.exec(text) ?? /\b([\d,]{3,})\s?(?:dollars|usd)\b/i.exec(text); return m ? Math.round(Number(m[1].replace(/,/g, '')) * (m[2] ? 1000 : 1)) : undefined }

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday']
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december']
/** The day someone means, looking ahead. "since Monday" and "last Friday" are about the past, so they do not count. */
export function findDay(text: string): string | null {
  const t = plain(text)
  const iso = /\b(20\d\d-\d\d-\d\d)\b/.exec(t)
  if (iso) return iso[1]
  if (/\bday after tomorrow\b/.test(t)) return addDays(TODAY, 2)
  if (/\b(tomorrow|tmrw)\b/.test(t)) return addDays(TODAY, 1)
  for (const [i, d] of DAYS.entries()) {
    const m = new RegExp(`(\\bsince|\\blast|\\bwas|\\bon and off since)?\\s*\\b(next )?${d}\\b`).exec(t)
    if (!m || m[1]) continue
    return addDays(TODAY, ((i - weekday(TODAY) + 7) % 7 || 7) + (m[2] && i > weekday(TODAY) ? 7 : 0))
  }
  for (const [i, m] of MONTHS.entries()) {
    const hit = new RegExp(`\\b(?:${m}|${m.slice(0, 3)})\\.? (\\d{1,2})(?:st|nd|rd|th)?\\b`).exec(t)
    if (!hit || Number(hit[1]) > 31 || !Number(hit[1])) continue
    const year = Number(TODAY.slice(0, 4)), at = (y: number) => `${y}-${String(i + 1).padStart(2, '0')}-${hit[1].padStart(2, '0')}`
    return at(year) >= TODAY ? at(year) : at(year + 1)
  }
  if (/\b(today|this (morning|afternoon)|now)\b/.test(t)) return TODAY
  return null
}
/** Minutes from midnight. Bare small numbers are taken as afternoon, the way people say "at 2". */
export function findTime(text: string): { at: number; exact: boolean } | null {
  const t = plain(text)
  const m = /\b(\d{1,2})(?::(\d\d))?\s?(am|pm)\b/.exec(t) ?? /\b(?:at|by|around|after|from)\s(\d{1,2})(?::(\d\d))?(?!\d|\s?(?:%|days|years|th\b))\b/.exec(t)
  if (m) {
    let h = Number(m[1])
    if (h < 24 && Number(m[2] ?? 0) < 60) {
      if (m[3] === 'pm' && h < 12) h += 12
      else if (m[3] === 'am' && h === 12) h = 0
      else if (!m[3] && h < 7) h += 12
      return { at: h * 60 + Number(m[2] ?? 0), exact: true }
    }
  }
  if (/\b(first thing|morning)\b/.test(t)) return { at: 480, exact: false }
  if (/\b(lunch|noon|midday)\b/.test(t)) return { at: 720, exact: false }
  if (/\b(afternoon|after lunch)\b/.test(t)) return { at: 780, exact: false }
  return null
}
export function findMonth(text: string): string | null {
  const t = plain(text), now = monthOf(TODAY)
  if (/\blast month\b/.test(t)) return monthOf(addMonths(`${now}-01`, -1))
  if (/\bthis month\b/.test(t)) return now
  for (const [i, m] of MONTHS.entries()) if (hasWord(t, m) && !(m === 'may' && !/\b(in|during|for) may\b/.test(t))) {
    const y = /\b(20\d\d)\b/.exec(t)?.[1], id = (year: number) => `${year}-${String(i + 1).padStart(2, '0')}`, year = Number(now.slice(0, 4))
    return y ? `${y}-${String(i + 1).padStart(2, '0')}` : id(year) <= now ? id(year) : id(year - 1)
  }
  return null
}
export const monthLabel = (id: string) => (id.slice(0, 4) === TODAY.slice(0, 4) ? monthName(id) : `${monthName(id)} ${id.slice(0, 4)}`)

const BROKEN = /\b(no|not|wont|doesnt|isnt|cant|stopped|stop|out|broken|broke|dead|died|clicks?|clicking|freezing|cold|down|quit|fail(s|ed|ing)?|trouble|problem|lost|wrong)\b/
const FRESH = /\b(new|replace(ment)?|replacing|install(ation)?|upgrade|swap)\b/
const TYPES: [string, (t: string) => boolean][] = [
  ['survey', (t) => /\b(heat loss|survey)\b/.test(t)],
  ['ducts', (t) => /\bducts?\b/.test(t) && !/\bductless\b/.test(t)],
  ['ductless', (t) => /\b(ductless|mini.?split)\b/.test(t)],
  ['waterheater', (t) => /\b(water heater|hot water tank)\b/.test(t)],
  ['humidifier', (t) => /\bhumidifier\b/.test(t)],
  ['rooftop', (t) => /\brooftop\b/.test(t)],
  ['heater', (t) => /\bunit heaters?\b/.test(t)],
  ['thermostat', (t) => /\bthermostat\b/.test(t)],
  ['filters', (t) => /\b(filters?|belts?)\b/.test(t) && !BROKEN.test(t)],
  ['furnace', (t) => FRESH.test(t) && /\bfurnace\b/.test(t)],
  ['ac', (t) => FRESH.test(t) && /\b(ac|air ?con(ditioner|ditioning)?|heat pump)\b/.test(t)],
  ['noheat', (t) => /\bno heat\b/.test(t) || (BROKEN.test(t) && /\b(furnace|heat|heating|boiler|radiators?|warm)\b/.test(t))],
  ['nocool', (t) => /\bno (cooling|ac|air)\b/.test(t) || (BROKEN.test(t) && /\b(ac|a c|air ?con(ditioner|ditioning)?|cooling)\b/.test(t))],
  ['boiler', (t) => /\bboiler\b/.test(t)],
  ['accheck', (t) => /\b(ac|air ?con(ditioner|ditioning)?)\b/.test(t)],
  ['tuneup', (t) => /\b(tune.?up|maintenance|annual|service|checkup|furnace|heat)\b/.test(t)],
  ['part', (t) => /\b(part|motor|noisy?|rattl|leak|bang|squeal|smell)/.test(t)],
]
/** The kind of work the words describe, or null when they do not say. */
export function findWork(w: Workspace, text: string): string | null {
  const t = plain(text), have = (id: string) => w.jobTypes.some((x) => x.id === id)
  const named = w.jobTypes.find((x) => hasWord(t, plain(x.name)))
  return named?.id ?? TYPES.find(([id, test]) => have(id) && test(t))?.[0] ?? null
}
export const isUrgent = (text: string) => { const t = plain(text); return !/\b(not urgent|no rush|no hurry|whenever|not an emergency)\b/.test(t) && /\b(asap|urgent(ly)?|emergency|right away|immediately|freezing|no heat|today|newborn|baby|elderly|cant wait|as soon as)\b/.test(t) }
