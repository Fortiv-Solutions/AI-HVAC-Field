import { memo, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { ArrowLeft, Ellipsis, FileText, Mail, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react'
import { quick } from '@/ai/chat'
import { customerSummary } from '@/ai/insights'
import { act, openLayer, useJobPanel } from '@/app/ui-state'
import { addCustomerNote, createJob, deleteCustomer, removeEquipment } from '@/data/actions'
import { equipmentLife } from '@/data/config'
import { customerHeat, daysLate, groupCustomers, invoiceByJob, isLate, isWorn, jobsByCustomer, oldestWorn, stageLabel, visitDueIn, type Heat } from '@/data/select'
import { useScope } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import type { BuildingKind, Customer, Equipment } from '@/data/types'
import { TODAY, dayName, monthName, monthYear, nearDate, shortDate, yearsOld } from '@/lib/dates'
import { cap, cx, money, plural, sum } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { Cutaway } from '@/scene/Cutaway'
import { OtherBranch } from '@/ui/OtherBranch'
import { can } from '@/data/access'
import { Button, Count, Empty, Headline, IconButton, Menu, SearchField } from '@/ui/kit'
import { NoteForm } from '../layers/JobPanel'

const Row = memo(function Row({ id, name, kind, heat, line, hot, amount, on, onPick }: { id: string; name: string; kind: BuildingKind; heat: Heat; line: string; hot: boolean; amount?: number; on: boolean; onPick: (id: string) => void }) {
  return (
    <button type="button" className={cx('cust-row', on && 'is-on')} aria-current={on || undefined} onClick={() => onPick(id)}>
      <BuildingIcon kind={kind} heat={heat} size={44} /><span><span className="strong truncate" style={{ display: 'block' }}>{name}</span><small className={cx('truncate', hot ? 'hot' : 'muted')}>{line}</small></span>{amount ? <span className="strong">{money(amount)}</span> : null}
    </button>
  )
})

interface RowData { c: Customer; hot: boolean; amount?: number; line: string }

/** What the building is telling you, in one line. */
function story(c: Customer) {
  const worn = oldestWorn(c)
  if (worn) return `The ${worn.type.toLowerCase()} is ${yearsOld(worn.installed)} years old.`
  const due = visitDueIn(c)
  if (due < 0) return `A plan visit is ${-due} ${plural(-due, 'day')} overdue.`
  if (due <= 30) return `A plan visit is due ${nearDate(c.nextVisit!)}.`
  return c.equipment.length ? 'Everything is in good shape.' : 'No equipment recorded yet.'
}

function Detail({ c, onBack }: { c: Customer; onBack: () => void }) {
  const w = useWorkspace()
  const navigate = useNavigate()
  const { openJob } = useJobPanel()
  const about = useMemo(() => customerSummary(w, c, true), [w, c])
  const [part, setPart] = useState<string | null>(null)
  const [all, setAll] = useState(false)
  const inv = invoiceByJob(w.invoices)
  const jobs = (jobsByCustomer(w.jobs).get(c.id) ?? []).filter((j) => j.stage !== 'lost').toSorted((a, b) => (inv.get(b.id)?.sent ?? b.date ?? b.created).localeCompare(inv.get(a.id)?.sent ?? a.date ?? a.created))
  const plan = w.plans.find((p) => p.id === c.planId)
  const late = jobs.map((j) => inv.get(j.id)).find((i) => i && isLate(i))
  const quoteFor = (e: Equipment) => {
    const typeId = ({ 'Gas furnace': 'furnace', 'Air conditioner': 'ac', 'Water heater': 'waterheater', Thermostat: 'thermostat' } as Record<string, string>)[e.type] ?? 'heater'
    const price = w.jobTypes.find((t) => t.id === typeId)?.price ?? 5000
    let id = ''
    act(`${c.name} added to new leads`, () => { id = createJob({ customerId: c.id, typeId, title: `New ${e.type.toLowerCase()}`, value: price, urgent: false, note: `Current one was installed in ${e.installed.slice(0, 4)}.`, booking: null }) })
    openLayer({ type: 'quote', jobId: id })
  }
  const remove = () => openLayer({ type: 'confirm', title: `Delete ${c.name}?`, body: `This also removes ${jobs.length} ${plural(jobs.length, 'job')} and every quote and invoice for them.`, action: 'Delete customer', onConfirm: () => { navigate('/customers'); act('Customer deleted', () => deleteCustomer(c.id), c.name) } })
  return (
    <>
      <section className="cust-main" aria-label={c.name}>
        <Button className="split-back" small icon={ArrowLeft} onClick={onBack}>All customers</Button>
        <Headline fact={c.name} rest={story(c)} />
        <div className="cust-actions">
          <Button variant="primary" onClick={() => openLayer({ type: 'call', customerId: c.id, jobId: late?.jobId })}>Call</Button>
          <Button onClick={() => openLayer({ type: 'newJob', customerId: c.id })}>New job</Button>
          <Menu trigger={<IconButton icon={Ellipsis} label="More actions" tip={false} />} items={[
            !!late && { label: 'Write reminder', icon: Mail, onSelect: () => openLayer({ type: 'message', about: 'invoice', id: late.number }) },
            { label: 'Edit customer', icon: Pencil, onSelect: () => openLayer({ type: 'customer', id: c.id }) },
            { label: 'New quote', icon: FileText, onSelect: () => openLayer({ type: 'quote', customerId: c.id }) },
            { label: c.planId ? 'Change plan' : 'Add to a plan', icon: ShieldCheck, onSelect: () => openLayer({ type: 'plan', customerId: c.id }) }, can('delete') && 'sep',
            can('delete') && { label: 'Delete customer', icon: Trash2, danger: true, onSelect: remove },
          ]} />
        </div>
        <Cutaway customer={c} selected={part} onSelect={setPart} />
        <table className="equip">
          <thead><tr><th>Equipment</th><th className="c-in">Installed</th><th>Age</th><th>Next</th><th><span className="sr">Actions</span></th></tr></thead>
          <tbody>{c.equipment.map((e) => { const age = yearsOld(e.installed), worn = isWorn(e); return (
            <tr key={e.id} className={part === e.id ? 'is-on' : undefined}>
              <td><button type="button" className="name" aria-pressed={part === e.id} onClick={() => setPart(part === e.id ? null : e.id)}>{e.type}{part === e.id && e.model ? <><br /><span className="muted" style={{ fontWeight: 400, fontSize: '0.8125rem' }}>{e.model}</span></> : null}</button></td>
              <td className="muted c-in">{e.installed.slice(0, 4)}</td><td className={worn ? 'hot' : 'muted'}>{age} {plural(age, 'year')}</td>
              <td>{worn ? <button type="button" className="link hot" onClick={() => quoteFor(e)}>Quote a new one</button> : <span className="muted">{equipmentLife[e.type].next}</span>}</td>
              <td><Menu trigger={<IconButton icon={Ellipsis} label={`More for ${e.type.toLowerCase()}`} small variant="ghost" tip={false} />} items={[{ label: 'Quote a replacement', icon: FileText, onSelect: () => quoteFor(e) }, { label: 'Edit', icon: Pencil, onSelect: () => openLayer({ type: 'equipment', customerId: c.id, id: e.id }) }, { label: 'Remove', icon: Trash2, danger: true, onSelect: () => { setPart(null); act(`${e.type} removed`, () => removeEquipment(c.id, e.id)) } }]} /></td>
            </tr>) })}</tbody>
        </table>
        <div className="cust-foot"><Button small icon={Plus} onClick={() => openLayer({ type: 'equipment', customerId: c.id })}>Add equipment</Button></div>
      </section>
      <aside className="cust-side" aria-label="Contact and jobs">
        <section className="about" aria-label="In short"><p>{about.text}</p>{about.next ? <Button small onClick={() => quick(about.next!.ask)}>{about.next.label}</Button> : null}</section>
        <section><dl className="dl">
          <dt>Phone</dt><dd>{c.phone}</dd><dt>Email</dt><dd>{c.email ? <a className="link" href={`mailto:${c.email}`}>{c.email}</a> : <span className="muted">Not recorded</span>}</dd>
          <dt>Address</dt><dd>{c.address || <span className="muted">Not recorded</span>}</dd><dt>Access</dt><dd>{c.access || <span className="muted">Not recorded</span>}</dd>
          <dt>Plan</dt><dd>{plan ? plan.name : <button type="button" className="link" onClick={() => openLayer({ type: 'plan', customerId: c.id })}>Add to a plan</button>}</dd>
          {c.nextVisit ? <><dt>Next visit</dt><dd className={visitDueIn(c) < 0 ? 'hot' : undefined}>{visitDueIn(c) <= 30 ? <button type="button" className="link" onClick={() => openLayer({ type: 'visit', customerId: c.id })}>{cap(nearDate(c.nextVisit))}, book it</button> : shortDate(c.nextVisit)}</dd></> : null}
          <dt>Branch</dt><dd>{w.branches.find((b) => b.id === c.branchId)?.name}</dd><dt>Since</dt><dd>{monthYear(c.since)}</dd>
        </dl></section>
        <h2 className="band" style={{ fontSize: 'inherit' }}>Jobs <Count n={jobs.length} /><span className="num">{money(sum(jobs, (j) => j.value))}</span></h2>
        {jobs.length === 0 ? <p className="muted" style={{ padding: '16px 28px' }}>No jobs yet.</p> : jobs.slice(0, all ? undefined : 6).map((j) => { const i = inv.get(j.id); const d = i ? daysLate(i) : 0; return (
          <button key={j.id} type="button" className="jobline" onClick={() => openJob(j.id)}><span className="grow"><span className="strong truncate" style={{ display: 'block' }}>{j.title}</span><small>{monthYear(i?.sent ?? j.date ?? j.created)}</small></span>{d ? <span className="hot">{d} {plural(d, 'day')} late</span> : j.stage !== 'paid' ? <span className="muted">{stageLabel(j.stage)}</span> : null}<span className="strong num" style={{ minWidth: 56 }}>{money(j.value)}</span></button>
        ) })}
        {jobs.length > 6 ? <div style={{ padding: '12px 28px' }}><Button small variant="ghost" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show all ${jobs.length}`}</Button></div> : null}
        <h2 className="band" style={{ fontSize: 'inherit' }}>Notes {c.notes.length ? <Count n={c.notes.length} /> : null}</h2>
        <section style={{ paddingBlock: '14px 40px' }}>{c.notes.toReversed().map((n) => <div className="note" key={n.id}><p>{n.text}</p><small>{n.by}, {shortDate(n.at)}</small></div>)}<NoteForm onAdd={(t) => addCustomerNote(c.id, t)} /></section>
      </aside>
    </>
  )
}

export default function Customers() {
  const full = useWorkspace()
  const w = useScope()
  const { id } = useParams()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const dq = useDeferredValue(q)
  const listRef = useRef<HTMLDivElement>(null)
  const groups = useMemo((): { id: string; label: string; rows: RowData[] }[] => {
    const g = groupCustomers(w)
    const s = dq.trim().toLowerCase()
    const ok = (c: Customer) => !s || c.name.toLowerCase().includes(s) || c.address.toLowerCase().includes(s) || c.phone.includes(s)
    const jobs = jobsByCustomer(w.jobs)
    const line = (c: Customer) => {
      const mine = jobs.get(c.id) ?? []
      const next = mine.filter((j) => j.stage === 'scheduled' && j.date).sort((a, b) => a.date!.localeCompare(b.date!))[0]
      if (mine.some((j) => j.stage === 'onsite')) return 'Technician on site'
      if (next) return `Job ${nearDate(next.date!)}`
      const open = mine.find((j) => j.stage === 'lead' || j.stage === 'quoted')
      if (open) return open.stage === 'lead' ? 'New lead' : 'Quote out'
      const last = mine.filter((j) => j.date && j.date <= TODAY).reduce((m, j) => (j.date! > m ? j.date! : m), '')
      return last ? `Last visit ${last.slice(0, 4) === '2027' || last > '2026-02' ? monthName(last) : monthYear(last)}` : 'No visits yet'
    }
    return [
      { id: 'late', label: 'Late', rows: g.late.filter(ok).map((c) => ({ c, hot: true, amount: g.lateBy.get(c.id)!.amount, line: `${g.lateBy.get(c.id)!.days} ${plural(g.lateBy.get(c.id)!.days, 'day')} late` })) },
      { id: 'due', label: 'Service due', rows: g.due.filter(ok).map((c) => { const d = visitDueIn(c); return { c, hot: d < 0, amount: undefined, line: d < 0 ? `${-d} ${plural(-d, 'day')} overdue` : d < 7 ? cap(d > 1 ? dayName(c.nextVisit!) : nearDate(c.nextVisit!)) : shortDate(c.nextVisit!) } }) },
      { id: 'rest', label: 'Everyone else', rows: g.rest.filter(ok).map((c) => ({ c, hot: false, amount: undefined, line: line(c) })) },
    ]
  }, [w, dq])
  const flat = groups.flatMap((g) => g.rows)
  const chosen = id ? w.customers.find((c) => c.id === id) : (flat.find((r) => r.c.id === 'priya-raman') ?? flat[0])?.c
  const pick = useMemo(() => (x: string) => navigate(`/customers/${x}`), [navigate])
  useEffect(() => { listRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }) }, [id])
  return (
    <div className={cx('cust', id && 'has-pick')}>
      <section className="cust-list" aria-label="Customers" ref={listRef}>
        <h1 className="sr">Customers</h1>
        <div className="cust-find"><SearchField value={q} onChange={setQ} placeholder={`Search ${w.customers.length} customers`} /><Button icon={Plus} aria-label="New customer" onClick={() => openLayer({ type: 'customer' })}><span>New</span></Button></div>
        {flat.length === 0 ? <Empty title={`Nobody matches “${q}”`} action={<Button onClick={() => setQ('')}>Clear search</Button>}>Try a street or a phone number.</Empty> : null}
        {groups.map((g) => g.rows.length ? <section key={g.id}><h2 className="band" style={{ fontSize: 'inherit' }}>{g.label}<Count n={g.rows.length} /></h2>{g.rows.map((r) => <Row key={r.c.id} id={r.c.id} name={r.c.name} kind={r.c.kind} heat={customerHeat(w, r.c.id)} line={r.line} hot={r.hot} amount={r.amount} on={r.c === chosen} onPick={pick} />)}</section> : null)}
      </section>
      {chosen ? <Detail key={chosen.id} c={chosen} onBack={() => navigate('/customers')} /> : full.customers.some((c) => c.id === id) ? <OtherBranch what="customer" /> : <Empty title={id ? 'This customer no longer exists' : 'Nobody to show'} action={<Button onClick={() => { setQ(''); navigate('/customers') }}>See all customers</Button>}>{id ? 'They were deleted, or the link is old.' : 'Clear the search to see everyone.'}</Empty>}
    </div>
  )
}
