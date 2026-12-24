import { useState } from 'react'
import { useNavigate } from 'react-router'
import { CalendarClock, Ellipsis, FileText, Phone, Trash2, UserRound, X } from 'lucide-react'
import { act, openLayer, useJobPanel, useSend } from '@/app/ui-state'
import { addJobNote, deleteJob, followUpQuote, moveJob, remindInvoice, setEnRoute, setJobValue, toggleCheck, updateJob } from '@/data/actions'
import { can } from '@/data/access'
import { STAGES, customerHeat, stageLabel } from '@/data/select'
import { useWorkspace } from '@/data/store'
import type { Job } from '@/data/types'
import { clockRange, nearDate, shortDate } from '@/lib/dates'
import { cap, cx, money } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { Log } from '@/ui/Log'
import { PartsUsed } from './PartsUsed'
import { Button, Empty, Field, IconButton, Menu, MoneyInput, Sheet, Tag } from '@/ui/kit'

export function NoteForm({ onAdd, placeholder = 'Add a note' }: { onAdd: (t: string) => void; placeholder?: string }) {
  const [text, setText] = useState('')
  return (
    <form className="note-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { onAdd(text.trim()); setText('') } }}>
      <input className="input" aria-label={placeholder} placeholder={placeholder} value={text} onChange={(e) => setText(e.target.value)} />
      <Button type="submit" disabled={!text.trim()}>Add</Button>
    </form>
  )
}

/** The one next step for each stage. */
export function useNextStep(job: Job | undefined) {
  const w = useWorkspace()
  const { busy, send } = useSend()
  const navigate = useNavigate()
  if (!job) return null
  const inv = w.invoices.find((i) => i.jobId === job.id)
  const quote = w.quotes.find((q) => q.jobId === job.id)
  const step = (label: string, run: () => void) => ({ label, run, busy: busy !== null })
  switch (job.stage) {
    case 'lead': return quote?.status === 'review' ? step('See request', () => navigate(`/approvals/${quote.number}`)) : job.urgent ? step('Book a technician', () => openLayer({ type: 'book', jobId: job.id })) : step(quote ? 'Finish quote' : 'Write quote', () => openLayer({ type: 'quote', jobId: job.id }))
    case 'quoted': return quote?.status === 'review' ? step('See request', () => navigate(`/approvals/${quote.number}`)) : step('Follow up', () => { if (quote) void send(job.id, 'Follow-up sent', () => followUpQuote(quote.number)) })
    case 'scheduled': return !job.techId ? step('Book a technician', () => openLayer({ type: 'book', jobId: job.id })) : job.enRoute ? step('Mark arrived', () => act('Technician on site', () => moveJob(job.id, 'onsite'))) : step('Mark on the way', () => act('Technician on the way', () => setEnRoute(job.id)))
    case 'onsite': return step('Finish job', () => act('Job finished, invoice drafted', () => moveJob(job.id, 'toinvoice')))
    case 'toinvoice': return step('Send invoice', () => void send(job.id, 'Invoice sent', () => moveJob(job.id, 'invoiced')))
    case 'invoiced': return step('Send reminder', () => { if (inv) void send(job.id, 'Reminder sent', () => remindInvoice(inv.number)) })
    default: return null
  }
}

export function JobPanel() {
  const { jobId, closeJob } = useJobPanel()
  const w = useWorkspace()
  const job = w.jobs.find((j) => j.id === jobId)
  const customer = w.customers.find((c) => c.id === job?.customerId)
  const next = useNextStep(job)
  const navigate = useNavigate()
  if (!jobId) return null
  if (!job || !customer) return <Sheet open onClose={closeJob} title="Job"><Empty title="This job no longer exists" action={<Button onClick={closeJob}>Close</Button>}>It was deleted, or the link is old.</Empty></Sheet>

  const quote = w.quotes.find((q) => q.jobId === job.id)
  const inv = w.invoices.find((i) => i.jobId === job.id)
  const tech = w.technicians.find((t) => t.id === job.techId)
  const at = STAGES.findIndex((s) => s.id === job.stage)
  const done = job.checklist.filter((c) => c.done).length
  const held = quote?.status === 'review'
  const locked = !!inv?.sent || job.stage === 'lost' || job.stage === 'paid'
  const foot = !!next || job.stage === 'quoted'
  const remove = () => openLayer({ type: 'confirm', title: 'Delete this job?', body: `This removes ${job.title.toLowerCase()} for ${customer.name}${inv ? `, along with invoice ${inv.number}` : quote ? `, along with quote ${quote.number}` : ''}.`, action: 'Delete job', onConfirm: () => { closeJob(); act('Job deleted', () => deleteJob(job.id)) } })
  return (
    <Sheet open onClose={closeJob} title={`${customer.name}, ${job.title}`}>
      <div className="job-head">
        <div className="row"><Tag tone={job.urgent && job.stage === 'lead' ? 'hot' : undefined}>{job.urgent && job.stage === 'lead' ? 'Waiting for someone' : held ? 'Waiting for approval' : job.stage === 'scheduled' && !job.techId ? 'Ready to book' : stageLabel(job.stage)}</Tag><span className="grow" />
          <Menu trigger={<IconButton icon={Ellipsis} label="More actions" small variant="ghost" tip={false} />} items={[
            !foot && { label: 'Call customer', icon: Phone, onSelect: () => openLayer({ type: 'call', customerId: customer.id, jobId: job.id }) },
            !locked && !held && job.stage !== 'onsite' && job.stage !== 'toinvoice' && { label: job.techId ? 'Change booking' : 'Book a technician', icon: CalendarClock, onSelect: () => openLayer({ type: 'book', jobId: job.id }) },
            !locked && quote?.status !== 'won' && { label: quote ? 'Edit quote' : 'Write quote', icon: FileText, onSelect: () => openLayer({ type: 'quote', jobId: job.id }) },
            { label: 'Open customer', icon: UserRound, onSelect: () => navigate(`/customers/${customer.id}`) },
            can('delete') && 'sep',
            can('delete') && { label: 'Delete job', icon: Trash2, danger: true, onSelect: remove },
          ]} />
          <IconButton icon={X} label="Close" small variant="ghost" tip={false} onClick={closeJob} /></div>
        <div className="job-cust" style={{ marginTop: 10 }}><BuildingIcon kind={customer.kind} heat={customerHeat(w, customer.id)} size={56} /><div className="grow"><h2>{customer.name}</h2><p className="muted">{job.title}, {money(job.value)}</p></div></div>
        {at >= 0 ? <div className="steps" role="img" aria-label={`Stage ${at + 1} of 6, ${stageLabel(job.stage)}`}>{STAGES.map((s, i) => <i key={s.id} className={cx(i < at && 'on', i === at && 'now')} />)}</div> : null}
      </div>
      <div className="job-body">
        <section className="job-sec"><dl className="dl">
          <dt>When</dt><dd>{job.date && job.start !== null ? <>{cap(nearDate(job.date))}, {clockRange(job.start, job.end!)}{job.lateBy ? <span className="hot"> · {job.lateBy} min late</span> : null}</> : <span className="muted">Not booked</span>}</dd>
          <dt>Technician</dt><dd>{tech?.name ?? <span className="muted">Nobody yet</span>}</dd>
          <dt>Address</dt><dd>{customer.address || <span className="muted">Not recorded</span>}</dd>
          <dt>Getting in</dt><dd>{customer.access || <span className="muted">Not recorded</span>}</dd>
          <dt>Phone</dt><dd>{customer.phone}</dd>
          {quote ? <><dt>Quote</dt><dd><button type="button" className="link" onClick={() => navigate(`/quotes/${quote.number}`)}>{quote.number}</button></dd></> : null}
          {inv ? <><dt>Invoice</dt><dd><button type="button" className="link" onClick={() => navigate(`/invoices/${inv.number}`)}>{inv.number}</button></dd></> : null}
        </dl></section>
        {!locked ? <section className="job-sec"><div className="grid2"><Field label="Work">{(p) => <input {...p} value={job.title} onChange={(e) => updateJob(job.id, { title: e.target.value })} />}</Field><Field label="Value in dollars">{(p) => <MoneyInput {...p} value={job.value} disabled={!!quote} onChange={(v) => setJobValue(job.id, v)} />}</Field></div>{quote ? <p className="field-hint" style={{ marginTop: 6 }}>The value follows quote {quote.number}.</p> : null}</section> : null}
        {job.checklist.length ? <section className="job-sec"><h3>Checklist <span className="muted">{done} of {job.checklist.length}</span></h3>{job.checklist.map((c) => <label className="check" key={c.id}><input type="checkbox" checked={c.done} onChange={() => toggleCheck(job.id, c.id)} />{c.label}</label>)}</section> : null}
        {job.stage === 'scheduled' || job.stage === 'onsite' || job.stage === 'toinvoice' || job.parts?.length ? <section className="job-sec"><h3>Parts used</h3><PartsUsed job={job} /></section> : null}
        <section className="job-sec"><h3>Notes</h3>{job.notes.map((n) => <div className="note" key={n.id}><p>{n.text}</p><small>{n.by}, {shortDate(n.at)}</small></div>)}<NoteForm onAdd={(t) => addJobNote(job.id, t)} /></section>
        <section className="job-sec"><h3>History</h3><Log items={job.log} /></section>
      </div>
      {foot ? <div className="job-foot">{next ? <Button variant="primary" className="grow" busy={next.busy} onClick={next.run}>{next.label}</Button> : null}<Button icon={Phone} onClick={() => openLayer({ type: 'call', customerId: customer.id, jobId: job.id })}>Call</Button></div> : null}
    </Sheet>
  )
}
