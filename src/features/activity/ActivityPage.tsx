import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Boxes, Download, FileText, Receipt, Settings2, Users, Wrench, type LucideIcon } from 'lucide-react'
import { approvers, useAccess } from '@/data/access'
import { useWorkspace } from '@/data/store'
import type { Area } from '@/data/types'
import { clockLong, longDate, nearDate } from '@/lib/dates'
import { downloadCsv } from '@/lib/download'
import { cap, count, plural } from '@/lib/format'
import { Button, Empty, Headline, NoAccess, SearchField } from '@/ui/kit'
import { TODAY } from '@/lib/dates'

const ICONS: Record<Area, LucideIcon> = { Jobs: Wrench, Quotes: FileText, Invoices: Receipt, Customers: Users, Stock: Boxes, Settings: Settings2 }
const PAGE = 60

export default function ActivityPage() {
  const w = useWorkspace()
  const { can } = useAccess()
  const [q, setQ] = useState('')
  const [who, setWho] = useState('')
  const [area, setArea] = useState('')
  const [shown, setShown] = useState(PAGE)
  const team = useMemo(() => [...new Set([...w.people, ...w.technicians].map((p) => p.name))], [w.people, w.technicians])
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return w.activity.filter((a) => (!who || a.by === who) && (!area || a.area === area) && (!s || `${a.text} ${a.detail ?? ''} ${a.by}`.toLowerCase().includes(s)))
  }, [w.activity, q, who, area])
  if (!can('activity')) return <NoAccess what="Activity records are" who={approvers(w)[0]?.name ?? 'an admin'} />
  const today = w.activity.filter((a) => a.at === TODAY)
  const people = new Set(today.map((a) => a.by)).size
  const filter = (f: () => void) => { f(); setShown(PAGE) }
  const days: { day: string; list: typeof rows }[] = []
  for (const a of rows.slice(0, shown)) { const d = days.at(-1); if (d?.day === a.at) d.list.push(a); else days.push({ day: a.at, list: [a] }) }
  const save = () => downloadCsv('callout-activity.csv', [['Date', 'Time', 'Person', 'Area', 'What happened', 'Record'], ...rows.map((a) => [a.at, clockLong(a.min), a.by, a.area, a.text, a.detail])])
  return (
    <div className="page">
      <div className="page-head"><Headline fact={`${cap(count(today.length, 'change'))} today.`} rest={today.length ? `Made by ${count(people, 'person', 'people')}.` : 'Every change to a record is kept here.'} /></div>
      <div className="bar">
        <SearchField value={q} onChange={(v) => filter(() => setQ(v))} placeholder="Search activity" />
        <select className="input" aria-label="Person" value={who} onChange={(e) => filter(() => setWho(e.target.value))}><option value="">Everyone</option>{team.map((n) => <option key={n}>{n}</option>)}</select>
        <select className="input" aria-label="Kind of record" value={area} onChange={(e) => filter(() => setArea(e.target.value))}><option value="">All records</option>{Object.keys(ICONS).map((n) => <option key={n}>{n}</option>)}</select>
        <span className="grow" /><span className="muted hide-s">{rows.length} {plural(rows.length, 'entry', 'entries')}</span>{can('export') ? <Button icon={Download} onClick={save}>Export</Button> : null}
      </div>
      {rows.length === 0 ? <Empty title="No activity matches" action={<Button onClick={() => filter(() => { setQ(''); setWho(''); setArea('') })}>Clear filters</Button>}>Try another person or kind of record.</Empty> : null}
      {days.map(({ day, list }) => (
        <section key={day} className="act-day" aria-label={longDate(day)}>
          <h2>{day === TODAY || nearDate(day) === 'yesterday' ? cap(nearDate(day)) : longDate(day)}</h2>
          <ol>{list.map((a) => { const Icon = ICONS[a.area]; const text = <><span className="strong">{a.text}</span>{a.detail ? <small>{a.detail}</small> : null}</>; return (
            <li key={a.id}><time>{clockLong(a.min)}</time><Icon size={16} strokeWidth={1.6} aria-hidden="true" />{a.to ? <Link to={a.to} className="grow">{text}</Link> : <span className="grow">{text}</span>}<span className="act-by">{a.by}</span></li>
          ) })}</ol>
        </section>
      ))}
      {rows.length > shown ? <div className="row" style={{ marginTop: 20 }}><Button onClick={() => setShown(shown + PAGE)}>Show more</Button><span className="muted">{shown} of {rows.length}</span></div> : null}
    </div>
  )
}
