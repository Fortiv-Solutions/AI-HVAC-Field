const usd = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 })
export const money = (n: number) => usd.format(Math.round(n))
export const compactMoney = (n: number) =>
  Math.abs(n) >= 10_000 ? `$${Math.round(n / 1000)}K` : money(n)

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve']
export const word = (n: number) => WORDS[n] ?? String(n)
export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
export const plural = (n: number, one: string, many = `${one}s`) => (n === 1 ? one : many)
/** "three quotes" */
export const count = (n: number, one: string, many?: string) => `${word(n)} ${plural(n, one, many)}`
export const isAre = (n: number) => (n === 1 ? 'is' : 'are')
export const initials = (name: string) => {
  const p = name.split(/\s+/).filter(Boolean)
  return ((p[0]?.[0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
}
export const firstName = (name: string) => name.split(' ')[0]

let seq = 0
export const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(seq++).toString(36)}`
export const sum = <T,>(list: readonly T[], f: (x: T) => number) => list.reduce((t, x) => t + f(x), 0)
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')
/** Keeps long job titles readable on a phone. */
export const shortTitle = (s: string) => (s.length > 34 ? `${s.slice(0, 32).trimEnd()}…` : s)
