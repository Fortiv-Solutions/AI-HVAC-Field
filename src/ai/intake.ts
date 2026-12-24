import type { Workspace } from '@/data/types'
import { gapFor, openSlots } from '@/data/select'
import { TODAY, clockLong, nearDate } from '@/lib/dates'
import { firstName } from '@/lib/format'
import { findCustomers, findDay, findMoney, findTech, findTime, findWork, isUrgent } from './parse'
import type { JobDraft, When } from './types'

const PHONE = /(?:\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/
const ADDRESS = /\b\d{1,5}\s+(?:[A-Z][\w'’]*\s+){1,3}(?:Street|St|Avenue|Ave|Road|Rd|Lane|Ln|Drive|Dr|Court|Ct|Boulevard|Blvd|Way|Place|Pl|Terrace)\b\.?/
const NAME = /(?:[Tt]his is|[Mm]y name is|[Mm]y name’s|[Ii]t’?'?s|[Ii] am|[Ii]’m|[Ii]'m|[Nn]ame:|[Cc]aller:|[Cc]ustomer:|[Ff]rom:?|[Ff]or)\s+([A-Z][\w'’-]+(?:\s+[A-Z][\w'’-]+){1,2})/
const SIGNED = /(?:^|\n)\s*(?:[Tt]hanks?,?|[Tt]hank you,?|[Cc]heers,?|[Rr]egards,?|[-–—])?\s*\n?\s*([A-Z][a-z'’-]+\s+[A-Z][\w'’-]+)\s*$/

/** The best gap for a day, a time and maybe a person. Never invents a time the diary cannot hold. */
export function findGap(w: Workspace, job: { id: string; customerId: string }, minutes: number, date: string, techId?: string, after?: number): When | null {
  if (date < TODAY) return null
  if (techId) { const g = gapFor(w, techId, date, minutes, after, job.id || undefined); return g ? { techId, date, ...g } : null }
  if (after !== undefined) {
    const all = w.technicians.filter((t) => t.active).flatMap((t) => { const g = gapFor(w, t.id, date, minutes, after, job.id || undefined); return g ? [{ techId: t.id, date, ...g }] : [] }).sort((a, b) => a.start - b.start)
    return all[0] ?? null
  }
  const s = openSlots(w, job, minutes, date)[0]
  return s ? { techId: s.tech.id, date, start: s.start, end: s.end } : null
}

/** Turns a pasted message or a described call into a job, using only what the words and the records say. */
export function readJob(w: Workspace, full: Workspace, text: string): JobDraft {
  const found: string[] = []
  const hits = findCustomers(w, text), known = hits.length === 1 ? hits[0] : null
  const phone = PHONE.exec(text)?.[0].trim() ?? '', address = ADDRESS.exec(text)?.[0].replace(/\.$/, '') ?? ''
  const name = known ? '' : (NAME.exec(text)?.[1] ?? SIGNED.exec(text)?.[1] ?? '').replace(/\s+(?:at|on|from|in)$/i, '')
  if (known) found.push(known.name); else if (name) found.push(`${name}, a new customer`)
  if (!known && phone) found.push('phone')
  if (!known && address) found.push('address')
  const typeId = findWork(w, text), type = w.jobTypes.find((t) => t.id === typeId) ?? w.jobTypes[0]
  if (typeId) found.push(type.name.toLowerCase())
  const day = findDay(text), time = findTime(text), tech = findTech(w, text)
  /* Asking for another day means today is not needed, however bad it sounds. */
  const urgent = isUrgent(text) && (!day || day === TODAY)
  if (urgent) found.push('needs someone today')
  const value = findMoney(text)
  if (value !== undefined) found.push('value')
  const booking = day && !(urgent && day === TODAY && !time && !tech) ? findGap(full, { id: '', customerId: known?.id ?? '' }, type.minutes, day, tech?.active ? tech.id : undefined, time?.at) : null
  if (booking) found.push(`${firstName(w.technicians.find((t) => t.id === booking.techId)!.name)} ${nearDate(booking.date)} at ${clockLong(booking.start)}`)
  return { customerId: known?.id ?? null, newName: name, phone: known ? '' : phone, address: known ? '' : address, typeId: type.id, value, urgent, note: text.trim().slice(0, 500), booking, found }
}
