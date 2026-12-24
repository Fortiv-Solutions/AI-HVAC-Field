import { useState } from 'react'
import { toast } from 'sonner'
import { readJobWithClaude, useClaude } from '@/ai/claude'
import { readJob } from '@/ai/intake'
import type { JobDraft } from '@/ai/types'
import { act, closeLayer, useJobPanel } from '@/app/ui-state'
import { createCustomer, createJob } from '@/data/actions'
import { openSlots } from '@/data/select'
import { useBranch, useScope } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import { NOW_MIN, TODAY } from '@/lib/dates'
import { Button, Dialog, Field, MoneyInput, Segmented } from '@/ui/kit'
import { BookingFields, bookingError, type Booking } from './BookingFields'
import { CustomerPicker, type Picked } from './CustomerPicker'

export function NewJob({ customerId, draft }: { customerId?: string; draft?: JobDraft }) {
  const w = useWorkspace()
  const scope = useScope()
  const { openJob } = useJobPanel()
  const [who, setWho] = useState<Picked>({ id: draft?.customerId ?? customerId ?? null, newName: draft?.newName ?? '' })
  const [phone, setPhone] = useState(draft?.phone ?? '')
  const [address, setAddress] = useState(draft?.address ?? '')
  const branch = useBranch()
  const [branchId, setBranchId] = useState((branch ?? w.branches[0]).id)
  const [typeId, setTypeId] = useState(draft?.typeId ?? w.jobTypes[0].id)
  const type = w.jobTypes.find((t) => t.id === typeId) ?? w.jobTypes[0]
  const [value, setValue] = useState(draft?.value ?? type.price)
  const [note, setNote] = useState(draft?.note ?? '')
  const [urgent, setUrgent] = useState(draft?.urgent ?? false)
  const [when, setWhen] = useState<'later' | 'book'>(draft?.booking ? 'book' : 'later')
  const [booking, setBooking] = useState<Booking>(() => draft?.booking ?? ({ techId: w.technicians.find((t) => t.active)?.id ?? '', date: TODAY, start: Math.ceil(NOW_MIN / 15) * 15, end: Math.ceil(NOW_MIN / 15) * 15 + type.minutes }))
  const [tried, setTried] = useState(false)
  const connected = useClaude((s) => !!s.key)
  const [words, setWords] = useState(''), [reading, setReading] = useState(false), [found, setFound] = useState<string[] | null>(null)
  /** Fills the form from someone's own words. Everything stays editable, and nothing is saved yet. */
  const fill = async () => {
    setReading(true)
    try {
      const d = connected ? await readJobWithClaude(scope, w, words) : readJob(scope, w, words)
      if (d.customerId || d.newName) setWho({ id: d.customerId, newName: d.newName })
      if (d.newName) { setPhone(d.phone); setAddress(d.address) }
      setTypeId(d.typeId); setValue(d.value ?? w.jobTypes.find((t) => t.id === d.typeId)?.price ?? 0)
      setNote(d.note); setUrgent(d.urgent)
      if (d.booking) { setBooking(d.booking); setWhen('book') }
      setFound(d.found)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'That could not be read.') }
    setReading(false)
  }

  const errors = {
    who: !who.id && !who.newName ? 'Choose a customer or add a new one.' : undefined,
    phone: who.newName && phone.replace(/\D/g, '').length < 10 ? 'Enter a phone number with ten digits.' : undefined,
    booking: when === 'book' ? bookingError(booking) ?? undefined : undefined,
  }
  const pickType = (id: string) => {
    const t = w.jobTypes.find((x) => x.id === id)!
    setTypeId(id); setValue(t.price); setBooking((b) => ({ ...b, end: b.start + t.minutes })); if (id === 'noheat') setUrgent(true)
  }
  const chooseWhen = (v: 'later' | 'book') => {
    setWhen(v)
    const best = v === 'book' ? openSlots(w, { id: '', customerId: who.id ?? '' }, type.minutes)[0] : undefined
    if (best) setBooking({ techId: best.tech.id, date: TODAY, start: best.start, end: best.end })
  }
  const save = () => {
    setTried(true)
    if (Object.values(errors).some(Boolean)) return
    let jobId = ''
    act(when === 'book' ? 'Job booked' : 'Job added to new leads', () => {
      const id = who.id ?? createCustomer({ name: who.newName, branchId, kind: 'house', phone, email: '', address, access: '', planId: null })
      jobId = createJob({ customerId: id, typeId, title: type.name, value, urgent, note: note.trim(), booking: when === 'book' ? booking : null })
    })
    closeLayer()
    openJob(jobId)
  }
  return (
    <Dialog open onClose={closeLayer} title="New job" foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>{when === 'book' ? 'Book job' : 'Add job'}</Button></>}>
      {draft || customerId ? null : (
        <form className="intake" onSubmit={(e) => { e.preventDefault(); void fill() }}>
          <Field label="Start from a message" hint={found ? undefined : 'A text, an email or what they said on the phone.'}>{(p) => <textarea {...p} rows={2} value={words} placeholder="Hi, it’s Ruth Adams. No heat since this morning, can someone come today?" onChange={(e) => setWords(e.target.value)} />}</Field>
          <div className="row"><p className="grow muted" role="status">{found ? (found.length ? `Found ${found.join(', ')}. Check the form below.` : 'Nothing could be read from that. Fill in the form below.') : ''}</p><Button type="submit" small disabled={!words.trim()} busy={reading}>Fill in</Button></div>
        </form>
      )}
      <CustomerPicker value={who} onChange={setWho} error={tried ? errors.who : undefined} allowNew />
      {who.newName ? (
        <div className="grid2">
          <Field label="Phone" error={tried ? errors.phone : undefined}>{(p) => <input {...p} type="tel" value={phone} placeholder="(612) 555-0100" onChange={(e) => setPhone(e.target.value)} />}</Field>
          <Field label="Address">{(p) => <input {...p} value={address} onChange={(e) => setAddress(e.target.value)} />}</Field>
          <Field label="Branch">{(p) => <select {...p} value={branchId} onChange={(e) => setBranchId(e.target.value)}>{w.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</Field>
        </div>
      ) : null}
      <div className="grid2">
        <Field label="Work">{(p) => <select {...p} value={typeId} onChange={(e) => pickType(e.target.value)}>{['Repairs', 'Maintenance', 'Installs', 'Inspections'].map((cat) => <optgroup key={cat} label={cat}>{w.jobTypes.filter((t) => t.category === cat).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</optgroup>)}</select>}</Field>
        <Field label="Value in dollars">{(p) => <MoneyInput {...p} value={value} onChange={setValue} />}</Field>
      </div>
      <Field label="What did they say?">{(p) => <textarea {...p} value={note} placeholder="Furnace clicks but will not light" onChange={(e) => setNote(e.target.value)} />}</Field>
      <label className="check"><input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} />Needs someone today</label>
      <div className="row"><Segmented label="When" value={when} onChange={chooseWhen} options={[{ id: 'later', label: 'Decide later' }, { id: 'book', label: 'Book a time' }]} /></div>
      {when === 'book' ? <BookingFields value={booking} onChange={setBooking} job={{ id: '', customerId: who.id ?? '' }} minutes={type.minutes} /> : null}
    </Dialog>
  )
}
