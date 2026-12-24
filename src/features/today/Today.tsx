import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { ChevronRight } from 'lucide-react'
import { show } from '@/ai/chat'
import { planToday, type Step } from '@/ai/insights'
import { act, openLayer, useJobPanel, useSend } from '@/app/ui-state'
import { useAccess } from '@/data/access'
import { bookJob, followUpQuote, remindInvoice } from '@/data/actions'
import { customerMap, isCold, isUnpaid, openSlots, techStatus, toChase, unpaidTotal, waitingCalls } from '@/data/select'
import { useScope } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import { TODAY, clock } from '@/lib/dates'
import { cap, count, firstName, money, sum } from '@/lib/format'
import { Neighbourhood } from '@/scene/Neighbourhood'
import { Avatar, Button, Count, Headline } from '@/ui/kit'

export default function Today() {
  const all = useWorkspace()
  const w = useScope()
  const navigate = useNavigate()
  const { openJob } = useJobPanel()
  const { busy, send } = useSend()
  const chase = useMemo(() => toChase(w), [w])
  const { can, me } = useAccess()
  const steps = useMemo(() => planToday({ w, full: all, can }), [w, all, me.roleId])
  const start = (s: Step) => (s.proposals.length ? show(`${s.title}. ${s.why}`, s.proposals) : navigate(s.to ?? '/today'))
  const review = () => show('Here is everything I would do today, most pressing first. Untick what you want to leave.', steps.flatMap((s) => s.proposals))
  const [picked, setPicked] = useState<string | null>(null)
  const open = chase.find((c) => c.id === picked) ?? chase[0]
  const waiting = useMemo(() => {
    const job = waitingCalls(w.jobs)[0]
    if (!job) return null
    const minutes = w.jobTypes.find((t) => t.id === job.typeId)?.minutes ?? 120
    return { job, slot: openSlots(all, job, minutes)[0] ?? null }
  }, [w, all])

  const unpaid = w.invoices.filter(isUnpaid).length
  const cold = w.quotes.filter((q) => isCold(q, w.company)).length
  const total = unpaidTotal(w) + sum(chase.filter((c) => c.kind === 'quote'), (c) => c.amount)
  const rest = [unpaid ? count(unpaid, 'unpaid invoice') : '', cold ? `${count(cold, 'quote')} to chase` : ''].filter(Boolean).join(', ')

  const patient = waiting && customerMap(w.customers).get(waiting.job.customerId)
  return (
    <div className="today">
      <section className="chase" aria-label="Money waiting">
        <Headline fact={total ? `${money(total)} is waiting.` : 'Nothing is waiting.'} rest={rest ? `${cap(rest)}.` : 'Every invoice is paid and every quote is warm.'} />
        {steps.length ? (
          <div className="plan-list">
            <h2 className="chase-title" style={{ fontSize: 'inherit' }}>Plan for today<span className="grow" /><Button small variant="ghost" onClick={review}>Review all</Button></h2>
            <ul>{steps.slice(0, 5).map((s) => <li key={s.id}><button type="button" className="chase-row" title={s.why} onClick={() => start(s)}><span className={s.hot ? 'hot truncate' : 'truncate'}>{s.title}</span><ChevronRight size={15} strokeWidth={1.8} /></button></li>)}</ul>
          </div>
        ) : null}
        <div className="chase-list">
          <h2 className="chase-title" style={{ fontSize: 'inherit' }}>To chase <Count n={chase.length} /></h2>
          {chase.length === 0 ? <p className="muted" style={{ padding: '4px 28px 24px' }}>All caught up for today. Late invoices and quiet quotes show up here.</p> : null}
          <ul>
            {chase.map((c) => (
              <li key={c.id}>
                {c === open ? (
                  <div className="chase-open">
                    <div className="strong"><button type="button" className="link" style={{ textDecorationColor: 'transparent' }} onClick={() => navigate(`/${c.kind}s/${c.id}`)}>{c.customer.name}</button><span>{money(c.amount)}</span></div>
                    <div><span className="muted">{c.job.title}</span><span className="hot">{c.status}</span></div>
                    <div className="row">
                      <Button small variant={waiting ? undefined : 'primary'} onClick={() => openLayer({ type: 'call', customerId: c.customer.id, jobId: c.job.id })}>Call</Button>
                      <Button small busy={busy === c.id} onClick={() => void send(c.id, c.kind === 'invoice' ? 'Reminder sent' : 'Follow-up sent', () => (c.kind === 'invoice' ? remindInvoice(c.id) : followUpQuote(c.id)), c.customer.name)}>{c.kind === 'invoice' ? 'Send reminder' : 'Send follow-up'}</Button>
                    </div>
                  </div>
                ) : <button type="button" className="chase-row" onClick={() => setPicked(c.id)}><span className="truncate">{c.customer.name}</span><span>{money(c.amount)}</span></button>}
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="today-map" aria-label="Neighbourhood">
        <div className="today-stage">
          <Neighbourhood waiting={waiting} onOpenJob={openJob} onOpenCustomer={(id) => navigate(`/customers/${id}`)} />
          {waiting && patient ? (
            <div className="alert">
              <p className="strong">{patient.name} {waiting.job.typeId === 'noheat' ? 'has no heat.' : 'needs someone today.'}</p>
              {waiting.slot ? (
                <><p className="muted" style={{ fontSize: '0.8125rem' }}>{firstName(waiting.slot.tech.name)} is {waiting.slot.minutesAway} min away, free at {clock(waiting.slot.start)}.</p>
                  <Button variant="primary" onClick={() => act(`${firstName(waiting.slot!.tech.name)} is going to ${patient.name}`, () => bookJob(waiting.job.id, waiting.slot!.tech.id, TODAY, waiting.slot!.start, waiting.slot!.end), `Today at ${clock(waiting.slot!.start)}`)}>Assign {firstName(waiting.slot.tech.name)}</Button></>
              ) : <><p className="muted">Nobody has a gap long enough today.</p><Button variant="primary" onClick={() => openLayer({ type: 'book', jobId: waiting.job.id })}>Pick a time</Button></>}
            </div>
          ) : null}
        </div>
        <div className="crew">
          {w.technicians.filter((t) => t.active).map((t) => {
            const s = techStatus(all, t.id, clock)
            return <button key={t.id} type="button" onClick={() => (s.job ? openJob(s.job.id) : navigate(`/technician/${t.id}`))}><Avatar name={t.name} tone={t.tone} /><span className="grow"><span className="strong truncate">{t.name}</span><span className={s.late ? 'hot' : 'muted'}>{s.text}</span></span></button>
          })}
        </div>
      </section>
    </div>
  )
}
