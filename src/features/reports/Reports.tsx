import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { forecast } from '@/ai/insights'
import { approvers, useAccess } from '@/data/access'
import { branchTable, buildReport, moneyOwed } from '@/data/report'
import { setBranch, useBranch, useScope } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import { monthName, monthYear } from '@/lib/dates'
import { downloadCsv } from '@/lib/download'
import { money, plural, sum } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { BarChart } from '@/ui/BarChart'
import { Avatar, Button, Count, Headline, NoAccess, Segmented } from '@/ui/kit'

export default function Reports() {
  const full = useWorkspace()
  const w = useScope()
  const branch = useBranch()
  const { can } = useAccess()
  const navigate = useNavigate()
  const [range, setRange] = useState<'6' | '12' | '24'>('12')
  const [month, setMonth] = useState<string | null>(null)
  const [table, setTable] = useState<'chart' | 'table'>('chart')
  const [more, setMore] = useState(false)
  const r = useMemo(() => buildReport(w, Number(range), month), [w, range, month])
  const owed = useMemo(() => moneyOwed(w), [w])
  const coming = useMemo(() => forecast(w), [w])
  const soon = Math.max(...coming.weeks.map((x) => x.total), 1)
  const branches = useMemo(() => branchTable(full, Number(range), month), [full, range, month])
  const change = r.prior.total ? Math.round(((r.last.total - r.prior.total) / r.prior.total) * 100) : 0
  const scope = month ? monthYear(month) : `Last ${range} months`
  const top = Math.max(...r.cats.map((c) => c.value), 1)
  const csv = () => {
    downloadCsv('callout-revenue.csv', [['Month', 'Received', 'Invoices'], ...r.months.map((m) => [m.id, m.total, m.jobs]), [], ['Technician', 'Jobs', 'Received'], ...r.techs.map((t) => [t.tech.name, t.jobs, t.total]), [], ['Branch', 'Received', 'Unpaid'], ...branches.map((b) => [b.branch.name, b.received, b.unpaid])])
    toast.success('Report downloaded', { description: 'callout-revenue.csv' })
  }
  if (!can('reports')) return <NoAccess what="Reports are" who={approvers(full)[0]?.name ?? 'an admin'} />
  const most = Math.max(...owed.map((o) => o.total), 1)
  return (
    <div className="page">
      <div className="page-head">
        <Headline fact={`${money(r.last.total)} came in during ${monthName(r.last.id)}.`} rest={change === 0 ? `The same as ${monthName(r.prior.id)}.` : `${Math.abs(change)}% ${change > 0 ? 'more' : 'less'} than ${monthName(r.prior.id)}.`} />
        <div className="tools"><Segmented label="Period" value={range} onChange={(v) => { setRange(v); setMonth(null) }} options={[{ id: '6', label: '6 months' }, { id: '12', label: '12 months' }, { id: '24', label: '2 years' }]} />{can('export') ? <Button icon={Download} onClick={csv}>Export</Button> : null}</div>
      </div>
      <dl className="stats">
        <div className="stat"><dt>Received</dt><dd>{money(r.total)}<small>{scope}</small></dd></div>
        <div className="stat"><dt>Average job</dt><dd>{money(r.jobs ? r.total / r.jobs : 0)}<small>{r.jobs} paid {plural(r.jobs, 'invoice')}</small></dd></div>
        <div className="stat"><dt>Quotes won</dt><dd>{r.winRate === null ? 'None' : `${r.winRate}%`}<small>{r.decided} decided, {money(r.wonValue)} won</small></dd></div>
        <div className="stat"><dt>Time to get paid</dt><dd>{r.daysToPay} {plural(r.daysToPay, 'day')}<small>From invoice to payment</small></dd></div>
      </dl>
      <div className="rep-grid">
        <section className="panel wide">
          <div className="panel-head"><div><h2>Money received</h2><p>{month ? `Showing ${monthYear(month)}` : 'Choose a month to see its figures'}</p></div><div className="row">{month ? <Button small variant="ghost" onClick={() => setMonth(null)}>Show all</Button> : null}<Segmented label="Show as" value={table} onChange={setTable} options={[{ id: 'chart', label: 'Chart' }, { id: 'table', label: 'Table' }]} /></div></div>
          {table === 'chart' ? <div style={{ padding: '6px 20px 18px' }}><BarChart label="Money received by month" format={money} selected={month} onSelect={(m) => setMonth(month === m ? null : m)} bars={r.months.map((m, i) => ({ id: m.id, label: m.label, value: m.total, note: `${m.jobs} ${plural(m.jobs, 'invoice')}${i === r.months.length - 1 ? ' so far' : ''}` }))} /></div>
            : <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Month</th><th className="num">Invoices</th><th className="num">Received</th></tr></thead><tbody>{r.months.toReversed().map((m) => <tr key={m.id}><td>{monthYear(m.id)}</td><td className="num muted">{m.jobs}</td><td className="num strong">{money(m.total)}</td></tr>)}</tbody></table></div>}
        </section>
        <section className="panel"><div className="panel-head"><div><h2>Money expected</h2><p>{money(coming.total)} of {money(coming.owed)} in four weeks</p></div></div>
          {coming.weeks.map((x) => <div className="hbar" key={x.label}><span>{x.label}</span><i style={{ width: `${(x.total / soon) * 100}%`, visibility: x.total ? undefined : 'hidden' }} /><span className="num">{money(x.total)}</span></div>)}
          <p className="panel-note">An estimate, from how long your last {coming.basis.toLocaleString('en-US')} paid invoices took.{coming.quotes >= 1 ? ` Quotes that are out could add about ${money(coming.quotes)}.` : ''}</p>
        </section>
        <section className="panel"><div className="panel-head"><div><h2>Money owed</h2><p>Unpaid invoices by how late they are, as of today</p></div></div>
          {owed.map((o) => <div className="hbar" key={o.label} title={`${o.label}: ${o.count} ${plural(o.count, 'invoice')}`}><span>{o.label}</span><i style={{ width: `${(o.total / most) * 100}%`, visibility: o.total ? undefined : 'hidden' }} /><span className="num">{money(o.total)}</span></div>)}
        </section>
        <section className="panel"><div className="panel-head"><div><h2>Kind of work</h2><p>{scope}</p></div></div>
          {r.cats.map((c) => <div className="hbar" key={c.name} title={`${c.name}: ${money(c.value)}, ${Math.round((c.value / Math.max(1, sum(r.cats, (x) => x.value))) * 100)}%`}><span>{c.name}</span><i style={{ width: `${(c.value / top) * 100}%` }} /><span className="num">{money(c.value)}</span></div>)}
        </section>
        <section className="panel"><div className="panel-head"><div><h2>Technicians</h2><p>{scope}</p></div></div>
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Name</th><th className="num">Jobs</th><th className="num">Hours</th><th className="num">Received</th></tr></thead><tbody>{r.techs.map((t) => <tr key={t.tech.id}><td><button type="button" className="row" onClick={() => navigate(`/technician/${t.tech.id}`)}><Avatar name={t.tech.name} tone={t.tech.tone} size={26} />{t.tech.name}</button></td><td className="num muted">{t.jobs}</td><td className="num muted">{Math.round(t.minutes / 60)}</td><td className="num strong">{money(t.total)}</td></tr>)}</tbody></table></div>
        </section>
        <section className="panel wide"><div className="panel-head"><div><h2>Branches</h2><p>{scope}. Choose one to see only its figures</p></div>{branch ? <Button small variant="ghost" onClick={() => setBranch('all')}>Show all</Button> : null}</div>
          <div className="tbl-wrap"><table className="tbl"><thead><tr><th>Branch</th><th className="num">Customers</th><th className="num">Unpaid</th><th className="num">Received</th></tr></thead><tbody>{branches.map((b) => <tr key={b.branch.id}><td><button type="button" className={b.branch.id === branch?.id ? 'link strong' : 'link'} aria-pressed={b.branch.id === branch?.id} onClick={() => setBranch(b.branch.id === branch?.id ? 'all' : b.branch.id)}>{b.branch.name}</button></td><td className="num muted">{b.customers}</td><td className="num muted">{money(b.unpaid)}</td><td className="num strong">{money(b.received)}</td></tr>)}</tbody></table></div>
        </section>
        <section className="panel wide"><div className="panel-head"><div><h2>Equipment worth replacing <Count n={r.aging.length} /></h2><p>Past its usual life, with no quote out yet</p></div></div>
          {r.aging.slice(0, more ? 40 : 5).map((a) => <div className="list-row" key={a.equipment.id}><BuildingIcon kind={a.customer.kind} heat="idle" size={40} /><button type="button" className="grow" onClick={() => navigate(`/customers/${a.customer.id}`)}><span className="strong">{a.customer.name}</span><small>{a.equipment.type}, {a.equipment.model}</small></button><span className="hot">{a.age} years</span><Button small onClick={() => navigate(`/customers/${a.customer.id}`)}>See building</Button></div>)}
          {r.aging.length > 5 ? <div className="list-row"><Button small variant="ghost" onClick={() => setMore(!more)}>{more ? 'Show fewer' : 'Show more'}</Button></div> : null}
        </section>
      </div>
    </div>
  )
}
