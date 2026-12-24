import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Ellipsis, Plus } from 'lucide-react'
import { act, openLayer } from '@/app/ui-state'
import { setPlan } from '@/data/actions'
import { isServiceDue, visitDueIn } from '@/data/select'
import { useScope } from '@/data/scope'
import { TODAY, addMonths, monthName, monthShort, nearDate, shortDate } from '@/lib/dates'
import { cap, count, isAre, money, plural, sum } from '@/lib/format'
import { BarChart } from '@/ui/BarChart'
import { BuildingIcon } from '@/scene/Building'
import { Button, Count, Empty, Headline, IconButton, Menu, SearchField } from '@/ui/kit'

export default function Plans() {
  const w = useScope()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const [planId, setPlanId] = useState('')
  const [month, setMonth] = useState<string | null>(null)
  const plans = new Map(w.plans.map((p) => [p.id, p]))
  const members = useMemo(() => w.customers.filter((c) => c.planId && c.nextVisit).sort((a, b) => a.nextVisit!.localeCompare(b.nextVisit!)), [w.customers])
  const due = members.filter(isServiceDue)
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => addMonths(`${TODAY.slice(0, 7)}-01`, i).slice(0, 7)).map((m) => ({ id: m, label: monthShort(m), value: members.filter((c) => (c.nextVisit! < TODAY ? TODAY : c.nextVisit!).startsWith(m)).length })), [members])
  const s = q.trim().toLowerCase()
  const shown = members.filter((c) => (!planId || c.planId === planId) && (!s || c.name.toLowerCase().includes(s)) && (!month || (c.nextVisit! < TODAY ? TODAY : c.nextVisit!).startsWith(month)))
  const yearly = sum(members, (c) => plans.get(c.planId!)?.price ?? 0)
  const when = (d: number, iso: string) => (d < 0 ? `${-d} ${plural(-d, 'day')} overdue` : `Due ${nearDate(iso)}`)
  return (
    <div className="page">
      <div className="page-head"><Headline fact={`${members.length} customers pay ${money(yearly)} a year.`} rest={due.length ? `${cap(count(due.length, 'visit'))} ${isAre(due.length)} due this week.` : 'No visits are due this week.'} /><Button icon={Plus} onClick={() => openLayer({ type: 'plan' })}>Add to a plan</Button></div>
      <section className="panel" aria-label="Visits due">
        <div className="panel-head"><h2>Visits due <Count n={due.length} /></h2></div>
        {due.length === 0 ? <p className="muted" style={{ padding: '4px 20px 20px' }}>All booked. Visits show up a week before they are due.</p> : due.map((c) => { const d = visitDueIn(c); return (
          <div className="list-row" key={c.id}><BuildingIcon kind={c.kind} heat="lit" size={44} /><button type="button" className="grow" onClick={() => navigate(`/customers/${c.id}`)}><span className="strong">{c.name}</span><small>{plans.get(c.planId!)?.name}</small></button><span className={d < 0 ? 'hot' : 'muted'}>{when(d, c.nextVisit!)}</span><Button small onClick={() => openLayer({ type: 'call', customerId: c.id })}>Call</Button><Button small onClick={() => openLayer({ type: 'visit', customerId: c.id })}>Book visit</Button></div>
        ) })}
      </section>
      <section className="sec"><div className="sec-head"><h2>Plans</h2></div>
        <div className="plans">{w.plans.map((p) => { const n = members.filter((c) => c.planId === p.id).length; return (
          <div className="plan" key={p.id}><h3><span>{p.name}</span><button type="button" className="muted link" onClick={() => navigate('/settings/prices')}>Edit</button></h3><p className="big">{money(p.price)} <span className="muted" style={{ fontSize: '0.875rem', letterSpacing: 0 }}>a year</span></p><p className="muted">{n} {plural(n, 'customer')}, {money(n * p.price)}</p><ul>{p.includes.map((x) => <li key={x}>{x}</li>)}</ul></div>
        ) })}</div>
      </section>
      <section className="sec panel"><div className="panel-head"><div><h2>Visits coming up</h2><p>Choose a month to see who is due</p></div>{month ? <Button small variant="ghost" onClick={() => setMonth(null)}>Show all months</Button> : null}</div><div style={{ padding: '8px 20px 18px' }}><BarChart label="Plan visits by month" bars={months} height={190} axis={String} format={(n) => `${n} ${plural(n, 'visit')}`} selected={month} onSelect={(m) => setMonth(month === m ? null : m)} /></div></section>
      <section className="sec">
        <div className="sec-head"><h2>Members</h2><Count n={shown.length} />{month ? <span className="tag">{monthName(month)}</span> : null}<SearchField value={q} onChange={setQ} placeholder="Search members" /><select className="input" style={{ width: 200 }} aria-label="Plan" value={planId} onChange={(e) => setPlanId(e.target.value)}><option value="">All plans</option>{w.plans.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div className="panel tbl-wrap">{shown.length === 0 ? <Empty title="No members match" action={<Button onClick={() => { setQ(''); setPlanId(''); setMonth(null) }}>Clear filters</Button>} /> : (
          <table className="tbl"><thead><tr><th>Customer</th><th>Plan</th><th>Next visit</th><th className="num">A year</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{shown.map((c) => (
            <tr key={c.id}><td><button type="button" className="strong link" style={{ textDecorationColor: 'transparent' }} onClick={() => navigate(`/customers/${c.id}`)}>{c.name}</button></td><td className="muted">{plans.get(c.planId!)?.name}</td><td className={visitDueIn(c) < 0 ? 'hot' : 'muted'}>{visitDueIn(c) < 0 ? when(visitDueIn(c), c.nextVisit!) : shortDate(c.nextVisit!)}</td><td className="num">{money(plans.get(c.planId!)?.price ?? 0)}</td>
              <td className="num" style={{ width: 1 }}><Menu trigger={<IconButton icon={Ellipsis} label={`More for ${c.name}`} small variant="ghost" tip={false} />} items={[{ label: 'Book visit', onSelect: () => openLayer({ type: 'visit', customerId: c.id }) }, { label: 'Change plan', onSelect: () => openLayer({ type: 'plan', customerId: c.id }) }, 'sep', { label: 'Cancel plan', danger: true, onSelect: () => openLayer({ type: 'confirm', title: 'Cancel this plan?', body: `${c.name} will stop getting plan visits and discounts.`, action: 'Cancel plan', onConfirm: () => act('Plan cancelled', () => setPlan(c.id, null), c.name) }) }]} /></td></tr>
          ))}</tbody></table>)}</div>
      </section>
    </div>
  )
}
