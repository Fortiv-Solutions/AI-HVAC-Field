import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ArrowLeft, Boxes } from 'lucide-react'
import { act, openLayer, useSend } from '@/app/ui-state'
import { approveOrder, approveQuote, withdraw } from '@/data/actions'
import { approvers, useAccess } from '@/data/access'
import { requests, type Request } from '@/data/reviews'
import { useScope } from '@/data/scope'
import { shortDate } from '@/lib/dates'
import { cap, count, cx, money, sum } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'
import { Button, Count, Empty, Headline, Segmented } from '@/ui/kit'
import { Paper } from '@/ui/Paper'

const limitOf = (r: Request, rules: { quoteLimit: number; orderLimit: number }) => (r.kind === 'quote' ? rules.quoteLimit : rules.orderLimit)

export default function Approvals() {
  const w = useScope()
  const { id } = useParams()
  const navigate = useNavigate()
  const { me, can } = useAccess()
  const { busy, send } = useSend()
  const all = useMemo(() => requests(w), [w])
  const linked = all.find((r) => r.id === id)
  const [tab, setTab] = useState<'waiting' | 'decided'>(linked && !linked.waiting ? 'decided' : 'waiting')
  const rows = all.filter((r) => r.waiting === (tab === 'waiting'))
  const pick = rows.find((r) => r.id === id) ?? linked ?? rows[0]
  const waiting = all.filter((r) => r.waiting)
  const of = (kind: Request['kind']) => sum(waiting.filter((r) => r.kind === kind), (r) => r.total)
  const parts = [of('quote') ? `${money(of('quote'))} in quotes` : '', of('order') ? `${money(of('order'))} in parts` : ''].filter(Boolean).join(', ')
  const yes = can('approve')
  const boss = approvers(w).map((p) => p.name).join(' or ')
  const approve = (r: Request) => {
    navigate('/approvals')
    if (r.kind === 'quote') void send(r.id, `${r.id} approved and sent`, () => approveQuote(r.id), r.name)
    else act(`${r.id} approved`, () => approveOrder(r.id), `${r.name} delivers in three days`)
  }
  return (
    <div className={cx('split', id && 'has-pick')}>
      <section className="split-list">
        <div className="page-head">
          <Headline fact={waiting.length ? `${cap(count(waiting.length, 'request'))} ${waiting.length === 1 ? 'needs' : 'need'} a decision.` : 'Nothing is waiting for a decision.'} rest={parts ? `${parts}.` : 'Large quotes and orders show up here first.'} />
          <Segmented label="Requests" value={tab} onChange={(t) => { setTab(t); navigate('/approvals') }} options={[{ id: 'waiting', label: 'Waiting' }, { id: 'decided', label: 'Decided' }]} />
        </div>
        <div className="doc-table">
          {rows.length === 0 ? <Empty title={tab === 'waiting' ? 'All decided' : 'No decisions yet'}>Quotes over {money(w.rules.quoteLimit)} and orders over {money(w.rules.orderLimit)} need approval.</Empty> : null}
          {(['quote', 'order'] as const).map((kind) => { const list = rows.filter((r) => r.kind === kind); return list.length ? (
            <section key={kind} aria-label={kind === 'quote' ? 'Quotes' : 'Parts orders'}>
              <div className="ask-band"><span>{kind === 'quote' ? 'Quotes' : 'Parts orders'}<Count n={list.length} /></span><span>{money(sum(list, (r) => r.total))}</span></div>
              {list.map((r) => (
                <div key={r.id} className={cx('ask-row doc-row', r === pick && 'is-on')}>
                  <Link className="doc-main" to={`/approvals/${r.id}`} aria-current={r === pick || undefined}>{r.customer ? <BuildingIcon kind={r.customer.kind} heat="outline" size={44} /> : <span className="ask-icon"><Boxes size={18} strokeWidth={1.6} /></span>}<span><span className="strong truncate">{r.name}</span><small>{r.title}</small></span></Link>
                  <span className="muted ask-by">{r.waiting ? `${r.review.by}, ${shortDate(r.review.at)}` : `${cap(r.review.decision === 'approved' ? 'approved' : 'sent back')} by ${r.review.decidedBy}`}</span>
                  <span className="num strong">{money(r.total)}</span>
                </div>
              ))}
            </section>
          ) : null })}
        </div>
      </section>
      <aside className="split-side" aria-label="Request">
        <Button className="split-back" small icon={ArrowLeft} onClick={() => navigate('/approvals')}>All requests</Button>
        {pick ? <>
          {pick.waiting && (yes || pick.review.by === me.name) ? (
            <div className="doc-actions">
              {yes ? <><Button variant="primary" busy={busy === pick.id} onClick={() => approve(pick)}>{pick.kind === 'quote' ? 'Approve and send' : 'Approve order'}</Button><Button onClick={() => openLayer({ type: 'sendBack', kind: pick.kind, id: pick.id })}>Send back</Button></> : null}
              {pick.review.by === me.name ? <Button variant={yes ? 'ghost' : undefined} onClick={() => act('Request withdrawn', () => withdraw(pick.kind, pick.id))}>Withdraw</Button> : null}
            </div>
          ) : null}
          <div className="ask-why">
            <p className="strong">{pick.review.by} asked on {shortDate(pick.review.at)}</p>
            {pick.review.note ? <p className="ink2">{pick.review.note}</p> : null}
            <p className="muted">{pick.waiting ? `${money(pick.total - limitOf(pick, w.rules))} over the ${money(limitOf(pick, w.rules))} limit` : `${pick.review.decision === 'approved' ? 'Approved' : 'Sent back'} by ${pick.review.decidedBy} on ${shortDate(pick.review.decidedAt!)}${pick.review.reason ? `: ${pick.review.reason}` : ''}`}</p>
            {pick.waiting && !yes ? <p className="muted">Waiting for {boss}.</p> : null}
          </div>
          <Paper company={w.company.name} number={pick.kind === 'quote' ? `Quote ${pick.id}` : `Order ${pick.id}`} name={pick.name} title={pick.title} kind={pick.customer?.kind} lines={pick.lines} meta={<p className="muted">{pick.waiting ? 'Not sent yet' : null}</p>} />
        </> : <Empty title="Nothing to decide">New requests open here.</Empty>}
      </aside>
    </div>
  )
}
