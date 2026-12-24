/** The demo runs on a fixed clock so every record stays consistent. */
export const TODAY = '2027-01-14'
export const NOW_MIN = 10 * 60 + 40

const DAY = 86_400_000
const parse = (iso: string) => new Date(`${iso.length === 7 ? `${iso}-01` : iso}T00:00:00Z`)
const fmt = (iso: string, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('en-US', { ...o, timeZone: 'UTC' }).format(parse(iso))

export const toIso = (d: Date) => d.toISOString().slice(0, 10)
export const addDays = (iso: string, n: number) => toIso(new Date(parse(iso).getTime() + n * DAY))
export const daysBetween = (from: string, to: string) =>
  Math.round((parse(to).getTime() - parse(from).getTime()) / DAY)
export const weekday = (iso: string) => parse(iso).getUTCDay()
export const monthOf = (iso: string) => iso.slice(0, 7)

export function addMonths(iso: string, n: number) {
  const d = parse(iso)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + n)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return toIso(d)
}

export const weekStart = (iso: string) => addDays(iso, -((weekday(iso) + 6) % 7))
export const longDate = (iso: string) => fmt(iso, { weekday: 'long', month: 'long', day: 'numeric' })
export const dayName = (iso: string) => fmt(iso, { weekday: 'long' })
export const monthName = (iso: string) => fmt(iso, { month: 'long' })
export const monthShort = (iso: string) => fmt(iso, { month: 'short' })
export const monthYear = (iso: string) => fmt(iso, { month: 'short', year: 'numeric' })

export function shortDate(iso: string) {
  return iso.slice(0, 4) === TODAY.slice(0, 4) || Math.abs(daysBetween(iso, TODAY)) < 60
    ? fmt(iso, { month: 'short', day: 'numeric' })
    : fmt(iso, { month: 'short', day: 'numeric', year: 'numeric' })
}

/** "today", "tomorrow", "Sunday" within the week, otherwise "Jan 23" */
export function nearDate(iso: string) {
  const d = daysBetween(TODAY, iso)
  if (d === 0) return 'today'
  if (d === 1) return 'tomorrow'
  if (d === -1) return 'yesterday'
  return d > 1 && d < 7 ? dayName(iso) : shortDate(iso)
}

export function yearsOld(installed: string) {
  const [y, m] = installed.split('-').map(Number)
  const [ty, tm] = TODAY.split('-').map(Number)
  return Math.max(0, ty - y - (tm < m ? 1 : 0))
}

export function clock(min: number) {
  const h = Math.floor(min / 60)
  const m = min % 60
  const h12 = ((h + 11) % 12) + 1
  return m ? `${h12}:${String(m).padStart(2, '0')}` : `${h12}`
}
export const clockLong = (min: number) => `${clock(min)}${min < 720 ? ' am' : ' pm'}`
export const clockRange = (a: number, b: number) => `${clock(a)} to ${clock(b)}`
export const toTimeInput = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
export const fromTimeInput = (v: string) => {
  const [h, m] = v.split(':').map(Number)
  return h * 60 + (m || 0)
}
