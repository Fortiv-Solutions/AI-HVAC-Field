import { useState } from 'react'
import { Copy, Phone } from 'lucide-react'
import { toast } from 'sonner'
import { act, closeLayer } from '@/app/ui-state'
import { bookJob, bookVisit, logCall, loseQuote, setPlan } from '@/data/actions'
import { nextOpening } from '@/data/select'
import { useWorkspace } from '@/data/store'
import { TODAY, addDays, clockLong, nearDate } from '@/lib/dates'
import { cap, firstName, money } from '@/lib/format'
import { Button, Dialog, Field, IconButton, Segmented } from '@/ui/kit'
import { BookingFields, bookingError, type Booking } from './BookingFields'
import { CustomerPicker, type Picked } from './CustomerPicker'

export function CallDialog({ customerId, jobId }: { customerId: string; jobId?: string }) {
  const w = useWorkspace()
  const c = w.customers.find((x) => x.id === customerId)
  const [outcome, setOutcome] = useState<'Spoke to them' | 'Left a message' | 'No answer'>('Spoke to them')
  const [note, setNote] = useState('')
  if (!c) return null
  const save = () => { act('Call logged', () => logCall(customerId, outcome, note.trim(), jobId), c.name); closeLayer() }
  const copy = () => navigator.clipboard.writeText(c.phone).then(() => toast.success('Number copied'), () => toast.error('Your browser blocked copying. Select the number instead.'))
  return (
    <Dialog open onClose={closeLayer} size="slim" title={`Call ${c.name}`} description={c.access || c.address} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>Log call</Button></>}>
      <div className="row"><a className="btn grow" href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}><Phone size={15} />{c.phone}</a><IconButton icon={Copy} label="Copy number" onClick={copy} /></div>
      <div className="field"><span className="legend">How did it go?</span><Segmented label="Outcome" value={outcome} onChange={setOutcome} options={[{ id: 'Spoke to them', label: 'Spoke' }, { id: 'Left a message', label: 'Message' }, { id: 'No answer', label: 'No answer' }]} /></div>
      <Field label="Note">{(p) => <textarea {...p} value={note} placeholder="Will pay on Friday" onChange={(e) => setNote(e.target.value)} />}</Field>
    </Dialog>
  )
}

/** Books an existing job, or a plan visit when only a customer is given. */
export function BookDialog({ jobId, customerId }: { jobId?: string; customerId?: string }) {
  const w = useWorkspace()
  const job = w.jobs.find((j) => j.id === jobId)
  const c = w.customers.find((x) => x.id === (job?.customerId ?? customerId))
  const minutes = job?.start != null && job.end != null ? job.end - job.start : w.jobTypes.find((t) => t.id === job?.typeId)?.minutes ?? 120
  const [b, setB] = useState<Booking>(() => {
    if (job?.techId && job.date && job.start != null && job.end != null) return { techId: job.techId, date: job.date < TODAY ? TODAY : job.date, start: job.start, end: job.end }
    const s = nextOpening(w, { id: job?.id ?? '', customerId: c?.id ?? '' }, minutes, job?.urgent ? TODAY : addDays(TODAY, 1))
    return s ? { techId: s.tech.id, date: s.date, start: s.start, end: s.end } : { techId: w.technicians[0]?.id ?? '', date: addDays(TODAY, 1), start: 480, end: 480 + minutes }
  })
  if (!c) return null
  const save = () => {
    if (bookingError(b)) return
    const tech = w.technicians.find((t) => t.id === b.techId)
    act(`${c.name} booked`, () => (job ? bookJob(job.id, b.techId, b.date, b.start, b.end) : bookVisit(c.id, b.techId, b.date, b.start, b.end)), `${firstName(tech?.name ?? '')}, ${nearDate(b.date)} at ${clockLong(b.start)}`)
    closeLayer()
  }
  return (
    <Dialog open onClose={closeLayer} title={job?.techId ? 'Change booking' : job ? 'Book a technician' : 'Book plan visit'} description={`${c.name}, ${job?.title.toLowerCase() ?? 'plan visit'}`} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" disabled={!!bookingError(b)} onClick={save}>{job?.techId ? 'Save booking' : 'Book'}</Button></>}>
      <BookingFields value={b} onChange={setB} job={{ id: job?.id ?? '', customerId: c.id }} minutes={minutes} />
    </Dialog>
  )
}

export function LoseDialog({ number }: { number: string }) {
  const [reason, setReason] = useState('Price')
  return (
    <Dialog open onClose={closeLayer} size="slim" title="Mark quote lost" description="It leaves the pipeline and counts in your win rate." foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={() => { act('Quote marked lost', () => loseQuote(number, reason)); closeLayer() }}>Mark lost</Button></>}>
      <Field label="Why?">{(p) => <select {...p} value={reason} onChange={(e) => setReason(e.target.value)}>{['Price', 'Went with another company', 'Putting it off', 'No reply', 'Other'].map((r) => <option key={r}>{r}</option>)}</select>}</Field>
    </Dialog>
  )
}

export function PlanDialog({ customerId }: { customerId?: string }) {
  const w = useWorkspace()
  const [who, setWho] = useState<Picked>({ id: customerId ?? null, newName: '' })
  const c = w.customers.find((x) => x.id === who.id)
  const [planId, setPlanId] = useState(c?.planId ?? w.plans[0].id)
  const [tried, setTried] = useState(false)
  const plan = w.plans.find((p) => p.id === planId)!
  const save = () => {
    setTried(true)
    if (!c) return
    act(c.planId ? 'Plan changed' : `${c.name} joined a plan`, () => setPlan(c.id, planId), plan.name)
    closeLayer()
  }
  return (
    <Dialog open onClose={closeLayer} size="slim" title={c?.planId ? 'Change plan' : 'Add to a plan'} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>{c?.planId ? 'Save plan' : 'Add to plan'}</Button></>}>
      <CustomerPicker value={who} onChange={setWho} error={tried && !c ? 'Choose a customer.' : undefined} />
      <Field label="Plan" hint={`${cap(plan.includes[0].toLowerCase())}. First visit in ${plan.every} months.`}>{(p) => <select {...p} value={planId} onChange={(e) => setPlanId(e.target.value)}>{w.plans.map((x) => <option key={x.id} value={x.id}>{x.name}, {money(x.price)} a year</option>)}</select>}</Field>
    </Dialog>
  )
}

export function ConfirmDialog({ title, body, action, onConfirm }: { title: string; body: string; action: string; onConfirm: () => void }) {
  return (
    <Dialog open onClose={closeLayer} size="slim" title={title} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="danger" onClick={() => { closeLayer(); onConfirm() }}>{action}</Button></>}>
      <p className="ink2">{body}</p>
    </Dialog>
  )
}
