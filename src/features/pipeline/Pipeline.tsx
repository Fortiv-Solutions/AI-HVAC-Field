import { memo, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import { DndContext, DragOverlay, KeyboardSensor, MouseSensor, TouchSensor, pointerWithin, rectIntersection, useDraggable, useDroppable, useSensor, useSensors, type CollisionDetection } from '@dnd-kit/core'
import { Ellipsis } from 'lucide-react'
import { toast } from 'sonner'
import { act, openLayer, useJobPanel } from '@/app/ui-state'
import { deleteJob, moveJob, stageGate } from '@/data/actions'
import { can } from '@/data/access'
import { STAGES, customerMap, daysLate, daysQuiet, invoiceByJob, isCold, isLate, pipelineJobs, quoteByJob, type Heat } from '@/data/select'
import { useScope } from '@/data/scope'
import { getWorkspace } from '@/data/store'
import type { Customer, Job, Stage } from '@/data/types'
import { TODAY, clock, clockRange, daysBetween, nearDate } from '@/lib/dates'
import { cap, count, cx, isAre, money, sum } from '@/lib/format'
import { Plate } from '@/scene/Plate'
import { Button, Count, Empty, Headline, IconButton, Menu, SearchField } from '@/ui/kit'
import { useNextStep } from '../layers/JobPanel'

interface CardData { job: Job; customer: Customer; hot: boolean; key: boolean; line: string; heat: Heat }
const overOrNear: CollisionDetection = (a) => { const p = pointerWithin(a); return p.length ? p : rectIntersection(a) }

/** Moves a job, or asks for a yes first when its quote needs one. */
function move(job: Job, name: string, to: Stage, label: string) {
  const gate = stageGate(getWorkspace(), job.id, to)
  if (gate === 'blocked') { toast.error(`The quote for ${name} is waiting for approval.`, { description: 'It can move once someone approves it.' }); return }
  act(gate === 'review' ? 'Quote sent for approval' : `${name} moved to ${label.toLowerCase()}`, () => moveJob(job.id, to), gate === 'review' ? name : undefined)
}

const Card = memo(function Card({ data, open, onToggle }: { data: CardData; open: boolean; onToggle: () => void }) {
  const { job, customer } = data
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({ id: job.id })
  const { openJob } = useJobPanel()
  const next = useNextStep(open ? job : undefined)
  return (
    <li ref={setNodeRef} className={cx('card', data.hot && 'is-hot', data.key && 'is-key', open && 'is-open', isDragging && 'is-dragging')}>
      <button type="button" className="card-row" {...attributes} {...listeners} aria-roledescription="job" aria-expanded={open} onClick={onToggle}><span className={open ? undefined : 'truncate'}>{customer.name}</span><span>{money(job.value)}</span></button>
      {open ? (
        <div className="card-more">
          <p className="muted">{data.line}</p>
          <div className="row">
            {next ? <Button small variant="primary" busy={next.busy} onClick={next.run}>{next.label}</Button> : null}<span className="grow" />
            <Menu trigger={<IconButton icon={Ellipsis} label={`More for ${customer.name}`} small variant="ghost" tip={false} />} items={[
              { label: 'Open job', onSelect: () => openJob(job.id) }, 'sep',
              ...STAGES.filter((s) => s.id !== job.stage).map((s) => ({ label: `Move to ${s.label.toLowerCase()}`, onSelect: () => move(job, customer.name, s.id, s.label) })), can('delete') && 'sep',
              can('delete') && { label: 'Delete job', danger: true, onSelect: () => openLayer({ type: 'confirm', title: 'Delete this job?', body: `This removes ${job.title.toLowerCase()} for ${customer.name}.`, action: 'Delete job', onConfirm: () => act('Job deleted', () => deleteJob(job.id)) }) },
            ]} />
          </div>
        </div>
      ) : null}
    </li>
  )
})

function Column({ stage, label, cards, openId, setOpenId, filtered }: { stage: Stage; label: string; cards: CardData[]; openId: string | null; setOpenId: (id: string | null) => void; filtered: boolean }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage })
  const plate = useMemo(() => cards.map((c) => ({ id: c.job.id, kind: c.customer.kind, heat: c.heat })), [cards])
  return (
    <section ref={setNodeRef} className={cx('col', isOver && 'is-over')} aria-label={label}>
      <Plate items={plate} />
      <div className="col-body">
        <h2 className="col-head" style={{ fontSize: 'inherit' }}>{label}<Count n={cards.length} /><span>{money(sum(cards, (c) => c.job.value))}</span></h2>
        <ul>{cards.map((c) => <Card key={c.job.id} data={c} open={openId === c.job.id} onToggle={() => setOpenId(openId === c.job.id ? null : c.job.id)} />)}</ul>
        {cards.length === 0 ? <p className="muted" style={{ padding: '10px 12px' }}>{filtered ? 'No match here' : 'Drop a job here'}</p> : null}
      </div>
    </section>
  )
}

export default function Pipeline() {
  const w = useScope()
  const [q, setQ] = useState('')
  const [tech, setTech] = useState('')
  const [openId, setOpenId] = useState<string | null>(() => w.quotes.find((x) => isCold(x, w.company))?.jobId ?? null)
  const [dragId, setDragId] = useState<string | null>(null)
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }), useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }))

  const all = pipelineJobs(w.jobs)
  const cards = useMemo(() => {
    const by = customerMap(w.customers), inv = invoiceByJob(w.invoices), quotes = quoteByJob(w.quotes)
    const s = q.trim().toLowerCase()
    const out = Object.fromEntries(STAGES.map((x) => [x.id, [] as CardData[]])) as Record<Stage, CardData[]>
    for (const job of all) {
      const customer = by.get(job.customerId)
      if (!customer || (tech && job.techId !== tech) || (s && !`${customer.name} ${job.title}`.toLowerCase().includes(s))) continue
      const i = inv.get(job.id), quote = quotes.get(job.id)
      let hot = false, key = false, line = job.title, heat: Heat = 'idle'
      switch (job.stage) {
        case 'lead': key = !!job.urgent; heat = key ? 'outline' : 'idle'; if (quote?.status === 'review') { line += ', waiting for approval'; break }; line += job.created === TODAY ? `, called ${job.calledAt}` : `, ${daysBetween(job.created, TODAY)} days ago`; break
        case 'quoted': key = !!quote && isCold(quote, w.company); heat = key ? 'outline' : 'idle'; if (quote) line += daysQuiet(quote) ? `, ${daysQuiet(quote)} days quiet` : ', contacted today'; break
        case 'scheduled': hot = !!job.lateBy; heat = 'lit'; line += job.lateBy ? `, ${job.lateBy} min late` : job.date ? `, ${nearDate(job.date)} ${clockRange(job.start!, job.end!)}` : ', ready to book'; break
        case 'onsite': heat = 'glow'; if (job.end) line += `, until ${clock(job.end)}`; break
        case 'toinvoice': key = true; heat = 'warm'; if (job.doneAt) line += `, done ${clock(job.doneAt)}`; break
        default: hot = !!i && isLate(i); heat = 'ember'; if (i) line += hot ? `, ${daysLate(i)} days late` : `, due ${nearDate(i.due!)}`
      }
      out[job.stage].push({ job, customer, hot, key, line, heat })
    }
    return out
  }, [all, w.customers, w.invoices, w.quotes, w.company, q, tech])

  const cold = w.quotes.filter((x) => isCold(x, w.company)).length
  const dragged = dragId ? Object.values(cards).flat().find((c) => c.job.id === dragId) : undefined
  const none = Object.values(cards).every((c) => c.length === 0)
  return (
    <div className="page pipe-page">
      <div className="page-head">
        <Headline fact={`${all.length} jobs, worth ${money(sum(all, (j) => j.value))}.`} rest={cold ? `${cap(count(cold, 'quote'))} ${isAre(cold)} going cold.` : 'Every quote has been followed up.'} />
      </div>
      <div className="bar">
          <SearchField value={q} onChange={setQ} placeholder="Search jobs" />
          <select className="input" aria-label="Technician" value={tech} onChange={(e) => setTech(e.target.value)}><option value="">All technicians</option>{w.technicians.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select>
      </div>
      {none ? <Empty title="No jobs match" action={<Button onClick={() => { setQ(''); setTech('') }}>Clear search</Button>}>Try another name, or show every technician.</Empty> : (
        <DndContext sensors={sensors} collisionDetection={overOrNear} onDragStart={(e) => { setDragId(String(e.active.id)); setOpenId(null) }} onDragCancel={() => setDragId(null)}
          onDragEnd={(e) => {
            setDragId(null)
            const c = Object.values(cards).flat().find((x) => x.job.id === e.active.id)
            const to = STAGES.find((s) => s.id === e.over?.id)
            if (c && to && c.job.stage !== to.id) move(c.job, c.customer.name, to.id, to.label)
          }}>
          <div className="pipe">{STAGES.map((s) => <Column key={s.id} stage={s.id} label={s.label} cards={cards[s.id]} openId={openId} setOpenId={setOpenId} filtered={!!(q || tech)} />)}</div>
          {createPortal(<DragOverlay dropAnimation={null}>{dragged ? <div className="drag"><span>{dragged.customer.name}</span><span>{money(dragged.job.value)}</span></div> : null}</DragOverlay>, document.body)}
        </DndContext>
      )}
    </div>
  )
}
