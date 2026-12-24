import { useMemo } from 'react'
import { conflictFor, customerMap, openSlots } from '@/data/select'
import { useWorkspace } from '@/data/store'
import { TODAY, addDays, clockLong, fromTimeInput, nearDate, toTimeInput, weekday } from '@/lib/dates'
import { firstName } from '@/lib/format'
import { Avatar, Field } from '@/ui/kit'

export interface Booking { techId: string; date: string; start: number; end: number }
export const bookingError = (b: Booking) =>
  b.date < TODAY ? 'Pick today or a later date.' : b.end <= b.start ? 'The finish must be after the start.' : null

/** Technician, date and time, with the best gaps offered first and clashes called out. */
export function BookingFields({ value, onChange, job, minutes }: { value: Booking; onChange: (b: Booking) => void; job: { id: string; customerId: string }; minutes: number }) {
  const w = useWorkspace()
  const { id, customerId } = job
  const slots = useMemo(() => {
    const today = openSlots(w, { id, customerId }, minutes, TODAY).slice(0, 2).map((s) => ({ ...s, date: TODAY }))
    let next = addDays(TODAY, 1)
    while (weekday(next) === 0) next = addDays(next, 1)
    return [...today, ...openSlots(w, { id, customerId }, minutes, next).slice(0, 2).map((s) => ({ ...s, date: next }))]
  }, [w, id, customerId, minutes])
  const clash = value.techId ? conflictFor(w.jobs, value.techId, value.date, value.start, value.end, id) : null
  const tech = w.technicians.find((t) => t.id === value.techId)
  const error = bookingError(value)
  return (
    <div className="stack">
      {slots.length ? (
        <div className="field">
          <span className="legend">Open times</span>
          <div className="slots">
            {slots.map((s) => (
              <button key={s.tech.id + s.date} type="button" className="slot" aria-pressed={value.techId === s.tech.id && value.date === s.date && value.start === s.start} onClick={() => onChange({ techId: s.tech.id, date: s.date, start: s.start, end: s.end })}>
                <Avatar name={s.tech.name} tone={s.tech.tone} size={24} /><span>{firstName(s.tech.name)} {nearDate(s.date)} at {clockLong(s.start)}</span>
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className="grid2">
        <Field label="Technician">{(p) => <select {...p} value={value.techId} onChange={(e) => onChange({ ...value, techId: e.target.value })}>{w.technicians.filter((t) => t.active).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>}</Field>
        <Field label="Date">{(p) => <input {...p} type="date" min={TODAY} value={value.date} onChange={(e) => { if (e.target.value) onChange({ ...value, date: e.target.value }) }} />}</Field>
        <Field label="Start">{(p) => <input {...p} type="time" step={900} value={toTimeInput(value.start)} onChange={(e) => { if (!e.target.value) return; const start = fromTimeInput(e.target.value); onChange({ ...value, start, end: Math.min(1439, start + (value.end - value.start)) }) }} />}</Field>
        <Field label="Finish">{(p) => <input {...p} type="time" step={900} value={toTimeInput(value.end)} onChange={(e) => { if (e.target.value) onChange({ ...value, end: fromTimeInput(e.target.value) }) }} />}</Field>
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : clash && tech ? <p className="hot" role="status">{firstName(tech.name)} is at {customerMap(w.customers).get(clash.customerId)?.name} until {clockLong(clash.end!)}. You can still book it.</p> : null}
    </div>
  )
}
