import { Link, NavLink, useParams } from 'react-router'
import { MapPin, Phone } from 'lucide-react'
import { jobBrief } from '@/ai/insights'
import { act, useJobPanel } from '@/app/ui-state'
import { addJobNote, moveJob, setEnRoute, toggleCheck } from '@/data/actions'
import { customerMap, jobsOn, lotOf, driveMinutes } from '@/data/select'
import { useWorkspace } from '@/data/store'
import type { Job } from '@/data/types'
import { TODAY, clock, clockRange, longDate } from '@/lib/dates'
import { cap, count, firstName, shortTitle } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { Avatar, Button, Empty, Headline } from '@/ui/kit'
import { NoteForm } from '../layers/JobPanel'
import { PartsUsed } from '../layers/PartsUsed'

const finished = (j: Job) => ['toinvoice', 'invoiced', 'paid'].includes(j.stage)

export default function TechnicianView() {
  const w = useWorkspace()
  const { id } = useParams()
  const { openJob } = useJobPanel()
  const crew = w.technicians.filter((t) => t.active)
  const tech = id ? w.technicians.find((t) => t.id === id) : crew[0]
  if (!tech) return <Empty title="This technician is not on the team" action={<Link className="btn" to="/technician">Pick someone else</Link>} />
  const by = customerMap(w.customers)
  const day = jobsOn(w.jobs, TODAY).filter((j) => j.techId === tech.id).sort((a, b) => a.start! - b.start!)
  const now = day.find((j) => j.stage === 'onsite') ?? day.find((j) => j.stage === 'scheduled')
  const left = day.filter((j) => !finished(j)).length
  const c = now ? by.get(now.customerId) : undefined
  const prev = now ? day.filter((j) => finished(j)).at(-1) : undefined
  const open = now?.checklist.filter((x) => !x.done).length ?? 0
  const brief = now ? jobBrief(w, now) : []
  const state = !now || !c ? '' : now.stage === 'onsite' ? `You are at ${c.name} until ${clock(now.end!)}.` : now.lateBy ? `${c.name} has waited ${now.lateBy} minutes.` : now.enRoute ? `On the way to ${c.name}.` : `Next is ${c.name} at ${clock(now.start!)}.`
  return (
    <div className="tech-page">
      <nav className="tech-pick" aria-label="Technicians">{crew.map((t) => <NavLink key={t.id} to={`/technician/${t.id}`} className={t.id === tech.id ? 'active' : ''}><Avatar name={t.name} tone={t.tone} size={26} />{firstName(t.name)}</NavLink>)}</nav>
      <div className="phone"><div className="phone-in">
        <p className="muted" style={{ marginBottom: 10 }}>{longDate(TODAY)}</p>
        <Headline fact={left ? `${cap(count(left, 'job'))} to go, ${firstName(tech.name)}.` : `All done, ${firstName(tech.name)}.`} rest={state || 'Nothing left on your list today.'} />
        {now && c ? (
          <section className="now-card" aria-label={c.name}>
            <div className="job-cust"><BuildingIcon kind={c.kind} heat={now.stage === 'onsite' ? 'glow' : 'lit'} size={64} halo={now.stage === 'onsite'} /><div className="grow"><h2>{c.name}</h2><p className="muted">{shortTitle(now.title)}, {clockRange(now.start!, now.end!)}</p></div></div>
            <div className="duo"><a className="btn" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(c.address)}`} target="_blank" rel="noreferrer"><MapPin size={16} />Directions</a><a className="btn" href={`tel:${c.phone.replace(/[^\d+]/g, '')}`}><Phone size={16} />Call</a></div>
            <dl className="dl" style={{ marginBottom: 16 }}><dt>Address</dt><dd>{c.address || 'Not recorded'}</dd>{c.access ? <><dt>Getting in</dt><dd>{c.access}</dd></> : null}{now.stage === 'scheduled' && prev && lotOf(c.name) ? <><dt>Drive</dt><dd>{driveMinutes(by.get(prev.customerId), c)} minutes</dd></> : null}</dl>
            {brief.length ? <div className="brief"><h3>{now.stage === 'onsite' ? 'Good to know' : 'Before you go'}</h3><ul className="plain">{brief.map((b) => <li key={b.text} className={b.hot ? 'hot' : undefined}>{b.text}</li>)}</ul></div> : null}
            {now.stage === 'onsite' ? <>
              <div role="group" aria-label="Checklist">{now.checklist.map((x) => <label className="check" key={x.id}><input type="checkbox" checked={x.done} onChange={() => toggleCheck(now.id, x.id, tech.name)} /><span className={x.done ? 'muted' : undefined}>{x.label}</span></label>)}</div>
              <Button variant="primary" block style={{ marginTop: 14 }} disabled={open > 0} onClick={() => act('Job finished', () => moveJob(now.id, 'toinvoice'), 'The office can send the invoice', tech.name)}>{open ? `${open} left on the checklist` : 'Finish job'}</Button>
            </> : now.enRoute ? <Button variant="primary" block onClick={() => act(`Arrived at ${c.name}`, () => moveJob(now.id, 'onsite'), undefined, tech.name)}>I have arrived</Button> : <Button variant="primary" block onClick={() => act(`On the way to ${c.name}`, () => setEnRoute(now.id), undefined, tech.name)}>Start driving</Button>}
            {now.stage === 'onsite' ? <div style={{ marginTop: 20 }}><h3 style={{ fontSize: 'inherit', marginBottom: 8 }}>Parts used</h3><PartsUsed job={now} by={tech.name} /></div> : null}
            <div style={{ marginTop: 18 }}><h3 style={{ fontSize: 'inherit', marginBottom: 8 }}>Notes</h3>{[...c.notes, ...now.notes].map((n) => <div className="note" key={n.id}><p>{n.text}</p><small>{n.by}</small></div>)}<NoteForm placeholder="What did you find?" onAdd={(t) => addJobNote(now.id, t, tech.name)} /></div>
          </section>
        ) : null}
        <h2 style={{ fontSize: 'inherit', margin: '26px 0 6px' }}>Your day</h2>
        {day.length === 0 ? <p className="muted">Nothing booked today.</p> : day.map((j) => { const x = by.get(j.customerId)!; return <button key={j.id} type="button" className="day-row" onClick={() => openJob(j.id)}><BuildingIcon kind={x.kind} heat={j.stage === 'onsite' ? 'glow' : finished(j) ? 'warm' : 'lit'} size={44} /><span className="grow"><span className="strong">{x.name}</span><small>{j.title}</small></span><span className={j.lateBy ? 'hot' : 'muted'}>{finished(j) ? 'Done' : clock(j.start!)}</span></button> })}
      </div></div>
    </div>
  )
}
