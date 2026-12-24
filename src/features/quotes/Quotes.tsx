import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Ellipsis, ExternalLink, FileText, Pencil, Plus, Printer, X } from 'lucide-react'
import { winChance } from '@/ai/insights'
import { act, openLayer, quoteSend, useJobPanel, useSend } from '@/app/ui-state'
import { acceptQuote, followUpQuote, saveQuote } from '@/data/actions'
import { customerMap, daysQuiet, isCold, isOpenQuote, jobMap, linesTotal } from '@/data/select'
import { useScope } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import type { Customer, Job, Quote } from '@/data/types'
import { addDays, shortDate } from '@/lib/dates'
import { cap, count, cx, isAre, money, plural, sum } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { OtherBranch } from '@/ui/OtherBranch'
import { Button, Count, Empty, Headline, IconButton, Menu, SearchField, Segmented } from '@/ui/kit'
import { Log } from '@/ui/Log'
import { Paper } from '@/ui/Paper'

interface Row { quote: Quote; job: Job; customer: Customer; total: number }
type Tab = 'open' | 'won' | 'lost'
const tabOf = (q: Quote): Tab => (q.status === 'won' ? 'won' : q.status === 'lost' ? 'lost' : 'open')

export default function Quotes() {
  const full = useWorkspace()
  const w = useScope()
  const { number } = useParams()
  const navigate = useNavigate()
  const { openJob } = useJobPanel()
  const { busy, send } = useSend()
  const linked = w.quotes.find((x) => x.number === number)
  const elsewhere = !linked && full.quotes.some((x) => x.number === number)
  const [tab, setTab] = useState<Tab>(linked ? tabOf(linked) : 'open')
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(40)

  const rows = useMemo(() => {
    const jobs = jobMap(w.jobs), by = customerMap(w.customers), s = q.trim().toLowerCase()
    return w.quotes.flatMap((quote): Row[] => {
      const job = jobs.get(quote.jobId), customer = job && by.get(job.customerId)
      if (!job || !customer || (s && !`${customer.name} ${quote.number} ${job.title}`.toLowerCase().includes(s))) return []
      return [{ quote, job, customer, total: linesTotal(quote.lines) }]
    })
  }, [w.quotes, w.jobs, w.customers, q])
  const recent = (a: Row, b: Row) => (b.quote.decided ?? '').localeCompare(a.quote.decided ?? '')
  const groups = tab === 'open' ? [
    { id: 'cold', label: 'Going cold', rows: rows.filter((r) => isCold(r.quote, w.company)).sort((a, b) => daysQuiet(b.quote) - daysQuiet(a.quote)) },
    { id: 'wait', label: 'Waiting for an answer', rows: rows.filter((r) => r.quote.status === 'sent' && !isCold(r.quote, w.company)) },
    { id: 'review', label: 'Waiting for approval', rows: rows.filter((r) => r.quote.status === 'review') },
    { id: 'draft', label: 'Drafts', rows: rows.filter((r) => r.quote.status === 'draft') },
  ] : [{ id: tab, label: tab === 'won' ? 'Won' : 'Lost', rows: rows.filter((r) => r.quote.status === tab).sort(recent) }]
  const visible = groups.flatMap((g) => g.rows)
  const pick = visible.find((r) => r.quote.number === number) ?? (number ? rows.find((r) => r.quote.number === number) : undefined) ?? visible[0]

  const chance = pick && winChance(w, pick.quote)
  const openQuotes = w.quotes.filter(isOpenQuote)
  const cold = w.quotes.filter((x) => isCold(x, w.company)).length
  const won = w.quotes.filter((x) => x.status === 'won'), lost = w.quotes.filter((x) => x.status === 'lost')
  const value = (l: Quote[]) => money(sum(l, (x) => linesTotal(x.lines)))
  const head = tab === 'open' ? [openQuotes.length ? `${value(openQuotes)} is out for a yes.` : 'No quotes are out.', cold ? `${cap(count(cold, 'quote'))} ${isAre(cold)} going cold.` : 'Nobody has gone quiet.']
    : tab === 'won' ? [`${value(won)} won in a year.`, `${Math.round((won.length / Math.max(1, won.length + lost.length)) * 100)}% of quotes get a yes.`] : [`${value(lost)} went elsewhere.`, `${lost.length} ${plural(lost.length, 'quote')} in a year.`]
  const status = (r: Row) => r.quote.status === 'review' ? { t: `Asked ${shortDate(r.quote.review!.at)}` } : r.quote.status === 'draft' ? { t: r.quote.review?.decision === 'returned' ? 'Sent back' : 'Draft', hot: r.quote.review?.decision === 'returned' } : r.quote.status === 'sent' ? (daysQuiet(r.quote) ? { t: `${daysQuiet(r.quote)} ${plural(daysQuiet(r.quote), 'day')} quiet`, hot: isCold(r.quote, w.company) } : { t: 'Contacted today' }) : { t: `${cap(r.quote.status)} ${shortDate(r.quote.decided!)}` }
  const follow = (r: Row) => void send(r.quote.number, 'Follow-up sent', () => followUpQuote(r.quote.number), r.customer.name)

  return (
    <div className={cx('split', number && 'has-pick')}>
      <section className="split-list">
        <div className="page-head"><Headline fact={head[0]} rest={head[1]} /><div className="tools"><Segmented<Tab> label="Quotes" value={tab} onChange={(t) => { setTab(t); setShown(40); navigate('/quotes') }} options={[{ id: 'open', label: 'Open' }, { id: 'won', label: 'Won' }, { id: 'lost', label: 'Lost' }]} /><Button icon={Plus} onClick={() => openLayer({ type: 'quote' })}>New quote</Button></div></div>
        <div className="split-tools"><SearchField value={q} onChange={setQ} placeholder="Search quotes" /></div>
        <div className="doc-table">
          <div className="doc-head"><span>Customer</span><span className="c-num">Number</span><span className="c-date">Sent</span><span>Status</span><span className="num">Amount</span><span /></div>
          {visible.length === 0 ? <Empty title={q ? `No quote matches “${q}”` : `No ${tab} quotes`} action={q ? <Button onClick={() => setQ('')}>Clear search</Button> : tab === 'open' ? <Button variant="primary" onClick={() => openLayer({ type: 'quote' })}>New quote</Button> : undefined}>{q ? 'Try a name or a quote number.' : 'Quotes move here when the customer decides.'}</Empty> : null}
          {groups.map((g) => g.rows.length === 0 ? null : (
            <section key={g.id} aria-label={g.label}>
              <div className="doc-band"><span>{g.label}<Count n={g.rows.length} /></span><span className="num">{money(sum(g.rows, (r) => r.total))}</span><span className="c-act" /></div>
              {g.rows.slice(0, shown).map((r) => { const s = status(r); return (
                <div key={r.quote.number} className={cx('doc-row', r === pick && 'is-on')}>
                  <Link className="doc-main" to={`/quotes/${r.quote.number}`} aria-current={r === pick || undefined}><BuildingIcon kind={r.customer.kind} heat={g.id === 'cold' ? 'outline' : g.id === 'won' ? 'warm' : 'idle'} size={44} /><span><span className="strong truncate">{r.customer.name}</span><small>{r.job.title}</small></span></Link>
                  <span className="muted c-num">{r.quote.number}</span><span className="muted c-date">{r.quote.sent ? shortDate(r.quote.sent) : ''}</span><span className={cx('c-status', s.hot ? 'hot' : 'muted')}>{s.t}</span><span className="num strong">{money(r.total)}</span>
                  <span className="doc-act">{g.id === 'cold' && r !== pick ? <Button small busy={busy === r.quote.number} onClick={() => follow(r)}>Follow up</Button> : null}</span>
                </div>
              ) })}
              {g.rows.length > shown ? <div style={{ padding: '16px 40px' }}><Button onClick={() => setShown(shown + 60)}>Show more</Button> <span className="muted">&nbsp;{shown} of {g.rows.length}</span></div> : null}
            </section>
          ))}
        </div>
      </section>
      <aside className="split-side" aria-label="Quote">
        <Button className="split-back" small icon={ArrowLeft} onClick={() => navigate('/quotes')}>All quotes</Button>
        {elsewhere ? <OtherBranch what="quote" /> : number && !linked ? <Empty title={`There is no quote ${number}`}>It may have been deleted with its job.</Empty> : pick ? <>
          <div className="doc-actions">
            {pick.quote.status === 'sent' ? <><Button variant="primary" onClick={() => openLayer({ type: 'message', about: 'quote', id: pick.quote.number })}>Write follow-up</Button><Button onClick={() => { act('Quote accepted', () => acceptQuote(pick.quote.number, pick.customer.name), 'Ready to book on the schedule'); openJob(pick.job.id) }}>Mark accepted</Button></> : null}
            {pick.quote.status === 'draft' ? <><Button variant="primary" busy={busy === pick.quote.number} onClick={() => void send(pick.quote.number, quoteSend(pick.quote.lines).done, () => saveQuote(pick.job.id, pick.quote.lines, true), pick.customer.name)}>{quoteSend(pick.quote.lines).label}</Button><Button onClick={() => openLayer({ type: 'quote', jobId: pick.job.id })}>Edit</Button></> : null}
            {pick.quote.status === 'lost' ? <Button onClick={() => void send(pick.quote.number, quoteSend(pick.quote.lines).held ? 'Quote sent for approval' : 'Quote sent again', () => saveQuote(pick.job.id, pick.quote.lines, true), pick.customer.name)} busy={busy === pick.quote.number}>Send again</Button> : null}
            {pick.quote.status === 'won' ? <Button onClick={() => openJob(pick.job.id)}>Open job</Button> : null}
            {pick.quote.status === 'review' ? <Button variant="primary" onClick={() => navigate(`/approvals/${pick.quote.number}`)}>See request</Button> : null}
            <Menu trigger={<IconButton icon={Ellipsis} label="More actions" tip={false} />} items={[
              { label: 'Customer view', icon: ExternalLink, onSelect: () => navigate(`/q/${pick.quote.number}`) },
              (pick.quote.status === 'sent' || pick.quote.status === 'review') && { label: 'Edit quote', icon: Pencil, onSelect: () => openLayer({ type: 'quote', jobId: pick.job.id }) },
              pick.quote.status !== 'won' && { label: 'Open job', icon: FileText, onSelect: () => openJob(pick.job.id) },
              { label: 'Print', icon: Printer, onSelect: () => setTimeout(() => window.print(), 50) },
              isOpenQuote(pick.quote) && 'sep',
              isOpenQuote(pick.quote) && { label: 'Mark lost', icon: X, danger: true, onSelect: () => openLayer({ type: 'lose', number: pick.quote.number }) },
            ]} />
          </div>
          {chance ? <p className="odds"><span className="strong">{chance.percent}% likely to be won.</span> <span className="muted">{chance.why}</span></p> : null}
          {pick.quote.status === 'draft' && pick.quote.review?.reason ? <p className="odds hot">{pick.quote.review.decidedBy} sent this back: {pick.quote.review.reason}</p> : null}
          <Paper company={w.company.name} number={`Quote ${pick.quote.number}`} name={pick.customer.name} title={pick.job.title} kind={pick.customer.kind} lines={pick.quote.lines}
            meta={pick.quote.sent ? <><p className="muted">Sent {shortDate(pick.quote.sent)}</p><p className="muted">{pick.quote.status === 'won' ? `Signed by ${pick.quote.signedBy ?? pick.customer.name}` : `Good until ${shortDate(addDays(pick.quote.sent, 30))}`}</p></> : <p className="muted">Draft</p>} />
          <Log items={pick.job.log} limit={6} />
        </> : <Empty title="Nothing selected">Pick a quote to read it.</Empty>}
      </aside>
    </div>
  )
}
