import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Download, Ellipsis, FileText, Pencil, Phone, Printer, X } from 'lucide-react'
import { act, openLayer, useJobPanel, useSend } from '@/app/ui-state'
import { payInvoice, payInvoices, remindInvoice, remindInvoices, reopenInvoice, sendInvoices } from '@/data/actions'
import { useAccess } from '@/data/access'
import { customerMap, daysLate, isLate, isUnpaid, jobMap, lateTotal, linesTotal, unpaidTotal } from '@/data/select'
import { useScope } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import type { Customer, Invoice, Job } from '@/data/types'
import { TODAY, clock, nearDate, shortDate } from '@/lib/dates'
import { downloadCsv } from '@/lib/download'
import { cx, money, plural, sum } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { OtherBranch } from '@/ui/OtherBranch'
import { Button, Count, Empty, Headline, IconButton, Menu, SearchField, Segmented } from '@/ui/kit'
import { Log } from '@/ui/Log'
import { Paper } from '@/ui/Paper'

interface Row { inv: Invoice; job: Job; customer: Customer; total: number }

const Tick = ({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) => <label className="tick check"><input type="checkbox" aria-label={label} checked={on} onChange={(e) => onChange(e.target.checked)} /></label>

export default function Invoices() {
  const full = useWorkspace()
  const w = useScope()
  const { can } = useAccess()
  const { number } = useParams()
  const navigate = useNavigate()
  const { openJob } = useJobPanel()
  const { busy, send } = useSend()
  const linked = w.invoices.find((i) => i.number === number)
  const [tab, setTab] = useState<'open' | 'paid'>(linked?.paid ? 'paid' : 'open')
  const [q, setQ] = useState('')
  const [shown, setShown] = useState(40)
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set())

  const rows = useMemo(() => {
    const jobs = jobMap(w.jobs), by = customerMap(w.customers), s = q.trim().toLowerCase()
    return w.invoices.flatMap((inv): Row[] => {
      const job = jobs.get(inv.jobId), customer = job && by.get(job.customerId)
      if (!job || !customer || (s && !`${customer.name} ${inv.number} ${job.title}`.toLowerCase().includes(s))) return []
      return [{ inv, job, customer, total: linesTotal(inv.lines) }]
    })
  }, [w.invoices, w.jobs, w.customers, q])
  const groups = tab === 'open' ? [
    { id: 'late', label: 'Late', rows: rows.filter((r) => isLate(r.inv)).sort((a, b) => daysLate(b.inv) - daysLate(a.inv)) },
    { id: 'due', label: 'Not due yet', rows: rows.filter((r) => isUnpaid(r.inv) && !isLate(r.inv)).sort((a, b) => a.inv.due!.localeCompare(b.inv.due!)) },
    { id: 'ready', label: 'Ready to send', rows: rows.filter((r) => !r.inv.sent) },
  ] : [{ id: 'paid', label: 'Paid', rows: rows.filter((r) => r.inv.paid).sort((a, b) => b.inv.paid!.localeCompare(a.inv.paid!) || Number(b.inv.number) - Number(a.inv.number)) }]
  const visible = groups.flatMap((g) => g.rows)
  const pick = visible.find((r) => r.inv.number === number) ?? (number ? rows.find((r) => r.inv.number === number) : undefined) ?? visible[0]
  const missing = number && !linked
  const elsewhere = missing && full.invoices.some((i) => i.number === number)

  const unpaid = unpaidTotal(w), late = lateTotal(w)
  const month = w.invoices.filter((i) => i.paid?.startsWith(TODAY.slice(0, 7)))
  const status = (r: Row) => r.inv.paid ? { t: `Paid ${shortDate(r.inv.paid)}` } : !r.inv.sent ? { t: r.job.doneAt ? `Done ${clock(r.job.doneAt)}` : 'Draft' } : isLate(r.inv) ? { t: `${daysLate(r.inv)} ${plural(daysLate(r.inv), 'day')} late`, hot: true } : { t: `Due ${nearDate(r.inv.due!)}` }
  const remind = (r: Row) => void send(r.inv.number, 'Reminder sent', () => remindInvoice(r.inv.number), r.customer.name)
  const sendAll = (list: Row[]) => void send('all', list.length > 1 ? `${list.length} invoices sent` : 'Invoice sent', () => sendInvoices(list.map((r) => r.inv.number)))

  /* Only what is on screen counts as chosen, so a search never hides something you are about to change. */
  const chosen = visible.filter((r) => ticked.has(r.inv.number))
  const unpaidPicked = chosen.filter((r) => isUnpaid(r.inv)), drafts = chosen.filter((r) => !r.inv.sent)
  const tick = (list: Row[], on: boolean) => setTicked((s) => { const n = new Set(s); for (const r of list) if (on) n.add(r.inv.number); else n.delete(r.inv.number); return n })
  const clear = () => setTicked(new Set())
  const many = (n: number, what: string) => `${n} ${plural(n, what)}`
  const numbers = (list: Row[]) => list.map((r) => r.inv.number)
  const save = (list: Row[]) => downloadCsv('callout-invoices.csv', [['Number', 'Customer', 'Work', 'Sent', 'Due', 'Paid', 'Amount'], ...list.map((r) => [r.inv.number, r.customer.name, r.job.title, r.inv.sent, r.inv.due, r.inv.paid, r.total])])

  return (
    <div className={cx('split', number && 'has-pick')}>
      <section className="split-list">
        <div className="page-head">
          {tab === 'open' ? <Headline fact={unpaid ? `${money(unpaid)} is unpaid.` : 'Everything is paid.'} rest={late ? `${money(late)} of it is late.` : unpaid ? 'None of it is late.' : 'New invoices show up when a job is finished.'} /> : <Headline fact={`${money(sum(month, (i) => linesTotal(i.lines)))} came in this month.`} rest={`From ${month.length} ${plural(month.length, 'invoice')}.`} />}
          <Segmented label="Invoices" value={tab} onChange={(t) => { setTab(t); setShown(40); clear(); navigate('/invoices') }} options={[{ id: 'open', label: 'Open' }, { id: 'paid', label: 'Paid' }]} />
        </div>
        <div className="split-tools"><SearchField value={q} onChange={(v) => { setQ(v); setShown(40) }} placeholder="Search invoices" /><span className="grow" />{can('export') ? <Button icon={Download} onClick={() => save(visible)}>Export</Button> : null}</div>
        <div className="doc-table">
          <div className="doc-head"><span>Customer</span><span className="c-num">Number</span><span className="c-date">Sent</span><span>Status</span><span className="num">Amount</span><span /></div>
          {visible.length === 0 ? <Empty title={q ? `No invoice matches “${q}”` : 'No open invoices'} action={q ? <Button onClick={() => setQ('')}>Clear search</Button> : undefined}>{q ? 'Try a name or an invoice number.' : 'Finish a job and its invoice is drafted here.'}</Empty> : null}
          {groups.map((g) => g.rows.length === 0 ? null : (
            <section key={g.id} aria-label={g.label}>
              <div className="doc-band"><Tick label={`Select all in ${g.label.toLowerCase()}`} on={g.rows.slice(0, shown).every((r) => ticked.has(r.inv.number))} onChange={(on) => tick(g.rows.slice(0, shown), on)} /><span>{g.label}<Count n={g.rows.length} /></span><span className="num">{money(sum(g.rows, (r) => r.total))}</span><span className="c-act doc-act">{g.id === 'ready' ? <Button small busy={busy === 'all'} onClick={() => sendAll(g.rows)}>{g.rows.length === 1 ? 'Send' : g.rows.length === 2 ? 'Send both' : 'Send all'}</Button> : null}</span></div>
              {g.rows.slice(0, shown).map((r) => { const s = status(r); return (
                <div key={r.inv.number} className={cx('doc-row', r === pick && 'is-on')}>
                  <Tick label={`Select invoice ${r.inv.number}`} on={ticked.has(r.inv.number)} onChange={(on) => tick([r], on)} />
                  <Link className="doc-main" to={`/invoices/${r.inv.number}`} aria-current={r === pick || undefined}><BuildingIcon kind={r.customer.kind} heat={g.id === 'late' ? 'ember' : g.id === 'paid' ? 'idle' : 'warm'} size={44} /><span><span className="strong truncate">{r.customer.name}</span><small>{r.job.title}</small></span></Link>
                  <span className="muted c-num">{r.inv.number}</span><span className="muted c-date">{r.inv.sent ? shortDate(r.inv.sent) : ''}</span><span className={cx('c-status', s.hot ? 'hot' : 'muted')}>{s.t}</span><span className="num strong">{money(r.total)}</span>
                  <span className="doc-act">{g.id === 'late' && r !== pick ? (r.inv.lastContact === TODAY ? <span className="muted">Reminded</span> : <Button small busy={busy === r.inv.number} onClick={() => remind(r)}>Remind</Button>) : null}</span>
                </div>
              ) })}
              {g.rows.length > shown ? <div style={{ padding: '16px 40px' }}><Button onClick={() => setShown(shown + 60)}>Show more</Button> <span className="muted">&nbsp;{shown} of {g.rows.length}</span></div> : null}
            </section>
          ))}
        </div>
        {chosen.length ? (
          <div className="bulk" role="region" aria-label="Selected invoices">
            <IconButton icon={X} label="Clear selection" small variant="ghost" onClick={clear} />
            <span><span className="strong">{chosen.length} selected</span> <span className="muted">{money(sum(chosen, (r) => r.total))}</span></span><span className="grow" />
            {drafts.length ? <Button small variant="primary" busy={busy === 'all'} onClick={() => { clear(); sendAll(drafts) }}>Send {drafts.length}</Button> : null}
            {unpaidPicked.length ? <><Button small busy={busy === 'bulk'} onClick={() => { clear(); void send('bulk', `${many(unpaidPicked.length, 'reminder')} sent`, () => remindInvoices(numbers(unpaidPicked))) }}>Send reminders</Button><Button small onClick={() => { clear(); act(`${many(unpaidPicked.length, 'invoice')} paid`, () => payInvoices(numbers(unpaidPicked)), money(sum(unpaidPicked, (r) => r.total))) }}>Mark paid</Button></> : null}
            {can('export') ? <Button small onClick={() => save(chosen)}>Export</Button> : null}
          </div>
        ) : null}
      </section>
      <aside className="split-side" aria-label="Invoice">
        <Button className="split-back" small icon={ArrowLeft} onClick={() => navigate('/invoices')}>All invoices</Button>
        {elsewhere ? <OtherBranch what="invoice" /> : missing ? <Empty title={`There is no invoice ${number}`}>It may have been deleted with its job.</Empty> : pick ? <>
          <div className="doc-actions">
            {pick.inv.paid ? <Button onClick={() => act('Invoice reopened', () => reopenInvoice(pick.inv.number))}>Mark unpaid</Button>
              : !pick.inv.sent ? <><Button variant="primary" busy={busy === pick.inv.number} onClick={() => void send(pick.inv.number, 'Invoice sent', () => sendInvoices([pick.inv.number]), pick.customer.name)}>Send invoice</Button><Button onClick={() => openLayer({ type: 'invoice', number: pick.inv.number })}>Edit</Button></>
              : <><Button variant="primary" onClick={() => openLayer({ type: 'message', about: 'invoice', id: pick.inv.number })}>Write reminder</Button><Button onClick={() => act(`Invoice ${pick.inv.number} paid`, () => payInvoice(pick.inv.number), money(pick.total))}>Mark paid</Button></>}
            <Menu trigger={<IconButton icon={Ellipsis} label="More actions" tip={false} />} items={[
              { label: 'Call customer', icon: Phone, onSelect: () => openLayer({ type: 'call', customerId: pick.customer.id, jobId: pick.job.id }) },
              isUnpaid(pick.inv) && { label: 'Edit invoice', icon: Pencil, onSelect: () => openLayer({ type: 'invoice', number: pick.inv.number }) },
              { label: 'Open job', icon: FileText, onSelect: () => openJob(pick.job.id) },
              { label: 'Print', icon: Printer, onSelect: () => setTimeout(() => window.print(), 50) },
            ]} />
          </div>
          <Paper company={w.company.name} number={`Invoice ${pick.inv.number}`} name={pick.customer.name} title={pick.job.title} kind={pick.customer.kind} lines={pick.inv.lines}
            meta={pick.inv.sent ? <><p className="muted">Sent {shortDate(pick.inv.sent)}</p><p className={isLate(pick.inv) ? 'hot' : 'muted'}>{pick.inv.paid ? `Paid ${shortDate(pick.inv.paid)}` : `Due ${shortDate(pick.inv.due!)}`}</p></> : <p className="muted">Draft</p>} />
          <Log items={pick.job.log} limit={6} />
        </> : <Empty title="Nothing selected">Pick an invoice to read it.</Empty>}
      </aside>
    </div>
  )
}
