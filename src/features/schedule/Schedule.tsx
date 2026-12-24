import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { DndContext, KeyboardSensor, MouseSensor, TouchSensor, pointerWithin, useDraggable, useDroppable, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { act, openLayer, useJobPanel } from '@/app/ui-state'
import { bookJob } from '@/data/actions'
import { conflictFor, customerMap, invoiceByJob, isLate, jobsOn, needsBooking, openSlots, type Heat, type Slot } from '@/data/select'
import { useBranch } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import type { Job, Technician } from '@/data/types'
import { NOW_MIN, TODAY, addDays, clock, clockLong, clockRange, longDate, monthShort, nearDate, shortDate, weekStart, weekday, dayName } from '@/lib/dates'
import { cap, count, cx, firstName, isAre, plural, word } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { Avatar, Button, Count, Headline, IconButton, Segmented } from '@/ui/kit'

const FROM = 7 * 60
const TO = 17 * 60
const HOURS = (TO - FROM) / 60
const left = (m: number) => `${((Math.max(FROM, m) - FROM) / (TO - FROM)) * 100}%`
const width = (a: number, b: number) => `${((Math.min(TO, b) - Math.max(FROM, a)) / (TO - FROM)) * 100}%`
const isDone = (j: Job) => ['toinvoice', 'invoiced', 'paid'].includes(j.stage)

function describe(j: Job) {
  if (isDone(j)) return { text: j.doneAt ? `Done ${clock(j.doneAt)}` : 'Done', hot: false }
  if (j.lateBy) return { text: `${j.lateBy} min late`, hot: true }
  if (j.stage === 'onsite') return { text: `Until ${clock(j.end!)}`, hot: false }
  return { text: clockRange(j.start!, j.end!), hot: false }
}

function Block({ job, onOpen }: { job: Job; onOpen: () => void }) {
  const w = useWorkspace()
  const c = customerMap(w.customers).get(job.customerId)!
  const branch = useBranch()
  const inv = invoiceByJob(w.invoices).get(job.id)
  const heat: Heat = job.stage === 'onsite' ? 'glow' : isDone(job) ? (inv && isLate(inv) ? 'ember' : 'warm') : 'lit'
  const { setNodeRef, listeners, attributes, transform, isDragging } = useDraggable({ id: job.id, disabled: isDone(job) })
  const d = describe(job)
  const long = job.end! - job.start! >= 105
  return (
    <button
      type="button" ref={setNodeRef} {...listeners} {...attributes} aria-roledescription="booking" onClick={onOpen}
      className={cx('block', job.stage === 'onsite' && 'is-live', isDone(job) && 'is-done', isDragging && 'is-dragging', branch && c.branchId !== branch.id && 'is-other')}
      style={{ left: left(job.start!), width: width(job.start!, job.end!), transform: transform ? `translate(${transform.x}px, ${transform.y}px)` : undefined, zIndex: isDragging ? 5 : undefined }}
    >
      {long ? <BuildingIcon kind={c.kind} heat={heat} size={job.end! - job.start! < 120 ? 50 : 62} halo={heat === 'glow'} /> : null}
      <span><span className="strong">{c.name}</span><small>{job.title}</small><small className={d.hot ? 'hot' : undefined}>{d.text}</small></span>
    </button>
  )
}

function Lane({ tech, jobs, slot, slotName, onOpen, onTake }: { tech: Technician; jobs: Job[]; slot: Slot | null; slotName: string; onOpen: (id: string) => void; onTake: () => void }) {
  const { setNodeRef, isOver } = useDroppable({ id: tech.id })
  return (
    <div className="board-row">
      <div className="board-name"><Avatar name={tech.name} tone={tech.tone} size={36} /><span><span className="strong">{tech.name}</span><br /><span className="muted" style={{ fontSize: '0.8125rem' }}>{jobs.length ? `${jobs.length} ${plural(jobs.length, 'job')}` : 'Free'}</span></span></div>
      <div ref={setNodeRef} className={cx('lane', isOver && 'is-over')} style={{ '--hours': HOURS } as React.CSSProperties}>
        {jobs.map((j) => <Block key={j.id} job={j} onOpen={() => onOpen(j.id)} />)}
        {slot ? <button type="button" className="gap" style={{ left: `calc(${left(slot.start)} + 5px)`, width: `calc(${width(slot.start, slot.end)} - 10px)` }} onClick={onTake}><span className="strong">{slotName} fits here</span><small>{slot.minutesAway} min away</small></button> : null}
      </div>
    </div>
  )
}

export default function Schedule() {
  const w = useWorkspace()
  const { openJob } = useJobPanel()
  const [params, setParams] = useSearchParams()
  const date = /^\d{4}-\d{2}-\d{2}$/.test(params.get('date') ?? '') ? params.get('date')! : TODAY
  const view = params.get('view') === 'week' ? 'week' : 'day'
  const go = (d: string, v = view) => setParams((p) => { const n = new URLSearchParams(p); if (d === TODAY) n.delete('date'); else n.set('date', d); if (v === 'week') n.set('view', 'week'); else n.delete('view'); return n }, { replace: true })
  const boardRef = useRef<HTMLDivElement>(null)
  const [dragging, setDragging] = useState(false)
  const sensors = useSensors(useSensor(MouseSensor, { activationConstraint: { distance: 6 } }), useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }), useSensor(KeyboardSensor, { keyboardCodes: { start: ['Space'], cancel: ['Escape'], end: ['Space'] } }))

  const by = customerMap(w.customers)
  const branch = useBranch()
  const jobs = useMemo(() => jobsOn(w.jobs, date).sort((a, b) => a.start! - b.start!), [w.jobs, date])
  const techs = w.technicians.filter((t) => t.active || jobs.some((j) => j.techId === t.id))
  const pending = needsBooking(w.jobs)
  const best = useMemo(() => pending.map((job) => ({ job, slot: date < TODAY ? null : openSlots(w, job, w.jobTypes.find((t) => t.id === job.typeId)?.minutes ?? 120, date)[0] ?? null })), [pending, w, date])
  const lead = best[0]?.slot ? best[0] : null
  const take = (b: { job: Job; slot: Slot | null }) => { if (b.slot) act(`${firstName(b.slot.tech.name)} booked for ${by.get(b.job.customerId)?.name}`, () => bookJob(b.job.id, b.slot!.tech.id, date, b.slot!.start, b.slot!.end), `${cap(nearDate(date))} at ${clockLong(b.slot.start)}`) }

  const late = jobs.filter((j) => j.lateBy).length
  const monday = weekStart(date)
  const days = Array.from({ length: 6 }, (_, i) => addDays(monday, i))
  const weekJobs = days.map((d) => jobsOn(w.jobs, d).sort((a, b) => a.start! - b.start!))
  const weekTotal = weekJobs.reduce((n, d) => n + d.length, 0)
  const n = view === 'day' ? jobs.length : weekTotal
  const tail = view === 'day' && date === TODAY ? 'today' : view === 'day' ? `on ${longDate(date)}` : monday === weekStart(TODAY) ? 'this week' : `in the week of ${shortDate(monday)}`
  const notes = [view === 'day' && late ? `${word(late)} ${isAre(late)} late` : '', pending.length ? `${view === 'day' && late && pending.length === 1 ? 'one more needs' : `${word(pending.length)} ${plural(pending.length, 'needs', 'need')}`} a technician` : ''].filter(Boolean).join(', ')

  const drop = (e: DragEndEvent) => {
    setDragging(false)
    const job = w.jobs.find((j) => j.id === e.active.id)
    const techId = e.over ? String(e.over.id) : null
    const lane = boardRef.current?.querySelector('.lane')
    if (!job || !techId || !lane) return
    const len = job.end! - job.start!
    const shift = Math.round((e.delta.x / lane.clientWidth) * (TO - FROM) / 15) * 15
    const start = Math.min(Math.max(FROM, job.start! + shift), Math.max(FROM, TO - len))
    if (start === job.start && techId === job.techId) return
    const clash = conflictFor(w.jobs, techId, date, start, start + len, job.id)
    const tech = w.technicians.find((t) => t.id === techId)!
    act(`${by.get(job.customerId)?.name} moved to ${firstName(tech.name)} at ${clockLong(start)}`, () => bookJob(job.id, techId, date, start, start + len), clash ? `Overlaps with ${by.get(clash.customerId)?.name}` : undefined)
  }
  const step = view === 'week' ? 7 : 1
  const move = (dir: 1 | -1) => { let d = addDays(date, dir * step); if (view === 'day' && weekday(d) === 0) d = addDays(d, dir); go(d) }

  return (
    <div className="page" style={{ paddingBottom: 0 }}>
      <div className="page-head">
        <Headline fact={`${cap(count(n, 'job'))} ${tail}.`} rest={notes ? `${cap(notes)}.` : 'Everyone knows where to be.'} />
        <div className="tools">
          {date !== TODAY ? <Button variant="ghost" onClick={() => go(TODAY)}>Today</Button> : null}
          <span className="strong" aria-live="polite">{view === 'day' ? longDate(date) : `${shortDate(days[0])} to ${monthShort(days[0]) === monthShort(days[5]) ? Number(days[5].slice(8)) : shortDate(days[5])}`}</span>
          <IconButton icon={ChevronLeft} label={view === 'week' ? 'Previous week' : 'Previous day'} small variant="ghost" onClick={() => move(-1)} />
          <IconButton icon={ChevronRight} label={view === 'week' ? 'Next week' : 'Next day'} small variant="ghost" onClick={() => move(1)} />
          <Segmented label="View" value={view} onChange={(v) => go(date, v)} options={[{ id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }]} />
        </div>
      </div>
      {view === 'day' ? (
        <div className="board-wrap" ref={boardRef}>
          <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={() => setDragging(true)} onDragCancel={() => setDragging(false)} onDragEnd={drop}>
            <div className="board">
              <div className="board-row"><div className="board-name strong" style={{ zIndex: 5 }}>Technician</div><div className="hours">{Array.from({ length: HOURS }, (_, i) => { const m = FROM + i * 60; return <span key={m} style={{ left: left(m) }}>{clock(m)}{m === FROM ? ' am' : m === 720 ? ' pm' : ''}</span> })}</div></div>
              {techs.map((t) => <Lane key={t.id} tech={t} jobs={jobs.filter((j) => j.techId === t.id)} slot={!dragging && lead?.slot?.tech.id === t.id ? lead.slot : null} slotName={lead ? firstName(by.get(lead.job.customerId)?.name ?? '') : ''} onOpen={openJob} onTake={() => lead && take(lead)} />)}
              {date === TODAY ? <div style={{ position: 'absolute', inset: '0 0 0 206px', pointerEvents: 'none' }}><div className="now-line" style={{ left: left(NOW_MIN) }}><b>{clock(NOW_MIN)}</b></div></div> : null}
            </div>
          </DndContext>
          <div className="board-row" style={{ borderBottom: 0, minWidth: 1180 }}>
            <div className="board-name strong">Unassigned <Count n={pending.length} /></div>
            <div className="unassigned">
              {pending.length === 0 ? <p className="muted">Every job has a technician.</p> : best.map((b, i) => {
                const c = by.get(b.job.customerId)!
                return (
                  <div className="unassigned-item" key={b.job.id}>
                    <BuildingIcon kind={c.kind} heat="outline" size={62} />
                    <button type="button" onClick={() => openJob(b.job.id)}><span className="strong">{c.name}</span><br /><span className="muted">{b.job.title}{b.job.calledAt && b.job.created === TODAY ? `, called ${b.job.calledAt}` : ''}</span></button>
                    {b.slot ? <Button variant={i ? undefined : 'primary'} onClick={() => take(b)}>Assign {firstName(b.slot.tech.name)} at {clock(b.slot.start)}</Button> : null}
                    <Button onClick={() => openLayer({ type: 'book', jobId: b.job.id })}>Pick a time</Button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="board-wrap"><div className="week">
          <div className="board-name strong" style={{ minHeight: 0 }}>Technician</div>
          {days.map((d) => <button key={d} type="button" className={cx('week-day', d === TODAY && 'is-today')} onClick={() => go(d, 'day')}>{dayName(d).slice(0, 3)} {Number(d.slice(8))}</button>)}
          {w.technicians.filter((t) => t.active).flatMap((t) => [
            <div key={t.id} className="board-name"><Avatar name={t.name} tone={t.tone} size={36} /><span className="strong">{t.name}</span></div>,
            ...days.map((d, i) => <div key={t.id + d} className="week-cell">{weekJobs[i].filter((j) => j.techId === t.id).map((j) => <button key={j.id} type="button" className={cx('chip', j.stage === 'onsite' && 'is-live', isDone(j) && 'is-done', branch && by.get(j.customerId)?.branchId !== branch.id && 'is-other')} onClick={() => openJob(j.id)}><span className="truncate" style={{ display: 'block' }}>{by.get(j.customerId)?.name}</span><small className="truncate">{clockLong(j.start!)}, {j.title.toLowerCase()}</small></button>)}</div>),
          ])}
        </div></div>
      )}
      <div className="agenda">
        {best.map((b, i) => { const c = by.get(b.job.customerId)!; return <section key={b.job.id}><div className="agenda-row" style={{ border: 0 }}><BuildingIcon kind={c.kind} heat="outline" size={44} /><button type="button" className="grow" onClick={() => openJob(b.job.id)}><span className="strong">{c.name}</span><small>{b.job.title}, no technician</small></button></div><Button variant={i ? undefined : 'primary'} block onClick={() => (b.slot && view === 'day' ? take(b) : openLayer({ type: 'book', jobId: b.job.id }))}>{b.slot && view === 'day' ? `Assign ${firstName(b.slot.tech.name)} at ${clock(b.slot.start)}` : 'Pick a time'}</Button></section> })}
        {(view === 'day' ? [date] : days).map((d, i) => (view === 'day' ? techs : [null]).map((t) => {
          const list = (view === 'day' ? jobs : weekJobs[i]).filter((j) => !t || j.techId === t.id)
          return (
            <section key={d + (t?.id ?? '')}>
              <div className="agenda-head">{t ? <><Avatar name={t.name} tone={t.tone} size={30} /><span className="strong">{t.name}</span></> : <span className={cx('strong', d === TODAY && 'hot')}>{longDate(d)}</span>}<Count n={list.length} /></div>
              {list.length === 0 ? <p className="muted">Nothing booked.</p> : list.map((j) => { const x = describe(j); const c = by.get(j.customerId)!; return <button key={j.id} type="button" className="agenda-row" onClick={() => openJob(j.id)}><BuildingIcon kind={c.kind} heat={j.stage === 'onsite' ? 'glow' : isDone(j) ? 'warm' : 'lit'} size={44} /><span className="grow"><span className="strong">{c.name}</span><small className="truncate">{j.title}</small></span><small className={x.hot ? 'hot' : undefined}>{x.text}</small></button> })}
            </section>
          )
        }))}
      </div>
    </div>
  )
}
