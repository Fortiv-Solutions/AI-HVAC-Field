import { useState } from 'react'
import { NavLink, Navigate, useParams } from 'react-router'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { act, openLayer } from '@/app/ui-state'
import { removeJobType, saveJobType, savePlan, saveTechnician, updateCompany } from '@/data/actions'
import { jobsOn, pipelineJobs } from '@/data/select'
import { resetWorkspace, usePrefs, useWorkspace, type Theme } from '@/data/store'
import type { Category, Company, JobType, Plan, Technician } from '@/data/types'
import { TODAY } from '@/lib/dates'
import { cx, money, plural, uid } from '@/lib/format'
import { Avatar, Button, Dialog, Empty, Field, Headline, IconButton, MoneyInput, Segmented, Tag } from '@/ui/kit'
import { download } from '@/lib/download'
import { useAccess } from '@/data/access'
import { useClaude } from '@/ai/claude'
import { AssistantTab } from './AssistantTab'
import { AccessTab, ApprovalsTab, BranchesTab } from './OfficeTabs'

const TABS = [['company', 'Company'], ['branches', 'Branches'], ['team', 'Team'], ['access', 'People and roles'], ['approvals', 'Approvals'], ['prices', 'Work and prices'], ['appearance', 'Appearance'], ['assistant', 'Assistant'], ['data', 'Data']]

function CompanyTab() {
  const { company } = useWorkspace()
  const [f, setF] = useState<Company>(company)
  const [tried, setTried] = useState(false)
  const set = (p: Partial<Company>) => setF({ ...f, ...p })
  const dirty = JSON.stringify(f) !== JSON.stringify(company)
  const err = { name: f.name.trim() ? undefined : 'Enter your company name.', email: /^\S+@\S+\.\S+$/.test(f.email) ? undefined : 'Check the email address.', termsDays: f.termsDays >= 1 && f.termsDays <= 90 ? undefined : 'Pick 1 to 90 days.', coldDays: f.coldDays >= 1 && f.coldDays <= 60 ? undefined : 'Pick 1 to 60 days.' }
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!Object.values(err).some(Boolean)) act('Company saved', () => updateCompany(f)) }}>
      <Field label="Company name" hint="Printed on every quote and invoice." error={tried ? err.name : undefined}>{(p) => <input {...p} value={f.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <div className="grid2"><Field label="Phone">{(p) => <input {...p} type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field><Field label="Email" error={tried ? err.email : undefined}>{(p) => <input {...p} type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />}</Field></div>
      <Field label="Address">{(p) => <input {...p} value={f.address} onChange={(e) => set({ address: e.target.value })} />}</Field>
      <div className="grid3">
        <Field label="Days to pay" hint="For new invoices." error={tried ? err.termsDays : undefined}>{(p) => <MoneyInput {...p} value={f.termsDays} onChange={(termsDays) => set({ termsDays })} />}</Field>
        <Field label="Quote goes cold after" hint="Days without contact." error={tried ? err.coldDays : undefined}>{(p) => <MoneyInput {...p} value={f.coldDays} onChange={(coldDays) => set({ coldDays })} />}</Field>
        <Field label="Hourly labor" hint="In dollars.">{(p) => <MoneyInput {...p} value={f.labourRate} onChange={(labourRate) => set({ labourRate })} />}</Field>
      </div>
      <div className="row"><Button type="submit" variant="primary" disabled={!dirty}>Save company</Button>{dirty ? <Button variant="ghost" onClick={() => setF(company)}>Discard</Button> : null}</div>
    </form>
  )
}

function TeamTab() {
  const w = useWorkspace()
  const [edit, setEdit] = useState<Technician | null>(null)
  const [tried, setTried] = useState(false)
  const start = (t?: Technician) => { setTried(false); setEdit(t ?? { id: '', name: '', phone: '', email: '', tone: w.technicians.length % 6, active: true }) }
  const save = () => { setTried(true); if (!edit?.name.trim()) return; act(edit.id ? 'Technician saved' : `${edit.name} joined the team`, () => saveTechnician({ ...edit, name: edit.name.trim(), id: edit.id || uid('t') })); setEdit(null) }
  const toggle = (t: Technician) => {
    const booked = pipelineJobs(w.jobs).filter((j) => j.techId === t.id && (j.stage === 'scheduled' || j.stage === 'onsite')).length
    if (t.active && booked) { toast.error(`${t.name} still has ${booked} booked ${plural(booked, 'job')}.`, { description: 'Move them to someone else first.' }); return }
    act(t.active ? `${t.name} is off the schedule` : `${t.name} is back on the schedule`, () => saveTechnician({ ...t, active: !t.active }))
  }
  return (
    <div>
      {w.technicians.map((t) => { const n = jobsOn(w.jobs, TODAY).filter((j) => j.techId === t.id).length; return <div className="set-row" key={t.id}><span className="row" style={{ gap: 13 }}><Avatar name={t.name} tone={t.tone} size={36} /><span><span className="strong">{t.name}</span><p>{t.phone || 'No phone'}, {n} {plural(n, 'job')} today</p></span></span><span className="row">{t.active ? null : <Tag>Off the schedule</Tag>}<Button small variant="ghost" onClick={() => toggle(t)}>{t.active ? 'Take off schedule' : 'Put back'}</Button><IconButton icon={Pencil} label={`Edit ${t.name}`} small variant="ghost" onClick={() => start(t)} /></span></div> })}
      <Button icon={Plus} style={{ marginTop: 18 }} onClick={() => start()}>Add technician</Button>
      {edit ? <Dialog open onClose={() => setEdit(null)} size="slim" title={edit.id ? 'Edit technician' : 'Add technician'} foot={<><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>{edit.id ? 'Save technician' : 'Add technician'}</Button></>}>
        <Field label="Name" error={tried && !edit.name.trim() ? 'Enter a name.' : undefined}>{(p) => <input {...p} autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
        <Field label="Phone">{(p) => <input {...p} type="tel" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />}</Field>
        <Field label="Email">{(p) => <input {...p} type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />}</Field>
      </Dialog> : null}
    </div>
  )
}

function PricesTab() {
  const w = useWorkspace()
  const [type, setType] = useState<JobType | null>(null)
  const [plan, setPlan] = useState<Plan | null>(null)
  const [tried, setTried] = useState(false)
  const inUse = (id: string) => w.jobs.some((j) => j.typeId === id)
  const save = () => { setTried(true); if (!type?.name.trim()) return; act(type.id ? 'Job type saved' : 'Job type added', () => saveJobType({ ...type, name: type.name.trim(), checklist: type.checklist.map((x) => x.trim()).filter(Boolean), id: type.id || uid('type') })); setType(null) }
  return (
    <div className="stack" style={{ gap: 28 }}>
      <section><div className="sec-head"><h2>Job types</h2><span className="grow" /><Button small icon={Plus} onClick={() => { setTried(false); setType({ id: '', name: '', category: 'Repairs', price: 0, minutes: 120, checklist: [] }) }}>Add job type</Button></div>
        <div className="panel tbl-wrap"><table className="tbl"><thead><tr><th>Work</th><th>Kind</th><th className="num">Hours</th><th className="num">Price</th><th><span className="sr">Edit</span></th></tr></thead><tbody>{w.jobTypes.map((t) => <tr key={t.id}><td className="strong">{t.name}</td><td className="muted">{t.category}</td><td className="num muted">{t.minutes / 60}</td><td className="num">{money(t.price)}</td><td className="num" style={{ width: 1 }}><IconButton icon={Pencil} label={`Edit ${t.name}`} small variant="ghost" onClick={() => { setTried(false); setType(t) }} /></td></tr>)}</tbody></table></div></section>
      <section><div className="sec-head"><h2>Service plans</h2></div><div className="panel">{w.plans.map((p, i) => <div className="list-row" key={p.id} style={i ? undefined : { border: 0 }}><span className="grow"><span className="strong">{p.name}</span><small>{p.includes.join(', ')}</small></span><span>{money(p.price)}</span><IconButton icon={Pencil} label={`Edit ${p.name}`} small variant="ghost" onClick={() => setPlan(p)} /></div>)}</div></section>
      {type ? <Dialog open onClose={() => setType(null)} title={type.id ? 'Edit job type' : 'Add job type'} foot={<>{type.id ? <Button variant="danger" icon={Trash2} disabled={inUse(type.id)} title={inUse(type.id) ? 'Jobs already use this type' : undefined} onClick={() => { act('Job type removed', () => removeJobType(type.id)); setType(null) }}>Remove</Button> : null}<span className="grow" /><Button variant="ghost" onClick={() => setType(null)}>Cancel</Button><Button variant="primary" onClick={save}>{type.id ? 'Save job type' : 'Add job type'}</Button></>}>
        <Field label="Name" error={tried && !type.name.trim() ? 'Enter a name.' : undefined}>{(p) => <input {...p} value={type.name} onChange={(e) => setType({ ...type, name: e.target.value })} />}</Field>
        <div className="grid3"><Field label="Kind">{(p) => <select {...p} value={type.category} onChange={(e) => setType({ ...type, category: e.target.value as Category })}>{['Repairs', 'Maintenance', 'Installs', 'Inspections'].map((c) => <option key={c}>{c}</option>)}</select>}</Field><Field label="Price in dollars">{(p) => <MoneyInput {...p} value={type.price} onChange={(price) => setType({ ...type, price })} />}</Field><Field label="Length">{(p) => <select {...p} value={type.minutes} onChange={(e) => setType({ ...type, minutes: Number(e.target.value) })}>{[...new Set([60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480, type.minutes])].sort((a, b) => a - b).map((m) => <option key={m} value={m}>{m / 60} {m === 60 ? 'hour' : 'hours'}</option>)}</select>}</Field></div>
        <Field label="Checklist" hint="One step per line. New jobs start with these.">{(p) => <textarea {...p} rows={6} value={type.checklist.join('\n')} onChange={(e) => setType({ ...type, checklist: e.target.value.split('\n') })} />}</Field>
      </Dialog> : null}
      {plan ? <Dialog open onClose={() => setPlan(null)} size="slim" title={`Edit ${plan.name.toLowerCase()}`} foot={<><Button variant="ghost" onClick={() => setPlan(null)}>Cancel</Button><Button variant="primary" disabled={!plan.name.trim()} onClick={() => { act('Plan saved', () => savePlan({ ...plan, includes: plan.includes.map((x) => x.trim()).filter(Boolean) })); setPlan(null) }}>Save plan</Button></>}>
        <Field label="Name">{(p) => <input {...p} value={plan.name} onChange={(e) => setPlan({ ...plan, name: e.target.value })} />}</Field>
        <Field label="Price a year in dollars">{(p) => <MoneyInput {...p} value={plan.price} onChange={(price) => setPlan({ ...plan, price })} />}</Field>
        <Field label="What is included" hint="One per line.">{(p) => <textarea {...p} rows={5} value={plan.includes.join('\n')} onChange={(e) => setPlan({ ...plan, includes: e.target.value.split('\n') })} />}</Field>
      </Dialog> : null}
    </div>
  )
}

export default function SettingsPage() {
  const { tab } = useParams()
  const w = useWorkspace()
  const { theme, collapsed, shortcuts } = usePrefs()
  const connected = useClaude((s) => !!s.key)
  const { can } = useAccess()
  /* Without permission only the settings that belong to this browser are left. */
  const tabs = can('settings') ? TABS : TABS.filter(([id]) => id === 'appearance' || id === 'assistant')
  if (!tab || (!can('settings') && tab !== 'appearance' && tab !== 'assistant')) return <Navigate to={`/settings/${tabs[0][0]}`} replace />
  const known = TABS.some(([id]) => id === tab)
  return (
    <div className="page">
      <div className="page-head"><Headline fact="Settings" rest={`How ${w.company.name} runs.`} /></div>
      <div className="settings">
        <nav className="settings-nav" aria-label="Settings">{tabs.map(([id, label]) => <NavLink key={id} to={`/settings/${id}`} className={({ isActive }) => cx('side-link', isActive && 'active')}>{label}</NavLink>)}</nav>
        <div>
          {!known ? <Empty title="There is no such setting">Pick a section from the list.</Empty> : null}
          {tab === 'company' ? <CompanyTab key={JSON.stringify(w.company)} /> : null}
          {tab === 'branches' ? <BranchesTab /> : null}
          {tab === 'access' ? <AccessTab /> : null}
          {tab === 'approvals' ? <ApprovalsTab key={JSON.stringify(w.rules)} /> : null}
          {tab === 'team' ? <TeamTab /> : null}
          {tab === 'prices' ? <PricesTab /> : null}
          {tab === 'assistant' ? <AssistantTab /> : null}
          {tab === 'appearance' ? <>
            <div className="set-row"><div><span className="strong">Color mode</span><p>System follows your device.</p></div><Segmented<Theme> label="Color mode" value={theme} onChange={(t) => usePrefs.setState({ theme: t })} options={[{ id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }, { id: 'system', label: 'System' }]} /></div>
            <div className="set-row"><div><span className="strong">Sidebar</span><p>Icons leaves more room for the board.</p></div><Segmented label="Sidebar" value={collapsed ? 'icons' : 'full'} onChange={(v) => usePrefs.setState({ collapsed: v === 'icons' })} options={[{ id: 'full', label: 'Full' }, { id: 'icons', label: 'Icons' }]} /></div>
            <div className="set-row"><div><span className="strong">Single-key shortcuts</span><p>N for a new job, G then a letter to change page. Press ? to see them all.</p></div><Segmented label="Single-key shortcuts" value={shortcuts ? 'on' : 'off'} onChange={(v) => usePrefs.setState({ shortcuts: v === 'on' })} options={[{ id: 'on', label: 'On' }, { id: 'off', label: 'Off' }]} /></div>
          </> : null}
          {tab === 'data' ? <>
            <div className="set-row"><div><span className="strong">Sample workspace</span><p>{w.customers.length} customers, {w.jobs.length} jobs and {w.invoices.length} invoices, kept in this browser. {connected ? 'Claude is connected, so the records it reads go to Anthropic.' : 'Nothing is sent to anyone.'}</p></div></div>
            <div className="set-row"><div><span className="strong">Download a copy</span><p>Everything as one JSON file.</p></div><Button onClick={() => { download('callout-data.json', 'application/json', JSON.stringify(w, null, 2)); toast.success('Copy downloaded', { description: 'callout-data.json' }) }}>Download</Button></div>
            <div className="set-row"><div><span className="strong">Start again</span><p>Puts the sample records back and drops your changes.</p></div><Button variant="danger" onClick={() => openLayer({ type: 'confirm', title: 'Put the sample data back?', body: 'Every change you made in this browser will be replaced by the original sample records.', action: 'Reset data', onConfirm: () => act('Sample data is back', resetWorkspace) })}>Reset data</Button></div>
          </> : null}
        </div>
      </div>
    </div>
  )
}
