import { useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Download, Ellipsis, Pencil, Plus, X } from 'lucide-react'
import { act, openLayer } from '@/app/ui-state'
import { cancelOrder, receiveOrder } from '@/data/actions'
import { useAccess } from '@/data/access'
import { inVans, isLow, needsOrder, onHand, onOrder, orderStatus, orderTotal, stockValue, WAREHOUSE } from '@/data/stock'
import { useWorkspace } from '@/data/store'
import type { Order } from '@/data/types'
import { nearDate, shortDate } from '@/lib/dates'
import { downloadCsv } from '@/lib/download'
import { cap, count, isAre, money, plural, sum } from '@/lib/format'
import { Button, Empty, Headline, IconButton, Menu, SearchField, Segmented } from '@/ui/kit'

function Parts() {
  const w = useWorkspace()
  const { can } = useAccess()
  const [q, setQ] = useState('')
  const [show, setShow] = useState<'all' | 'low'>('all')
  const edit = can('stock')
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase()
    return w.parts.filter((p) => (show === 'all' || isLow(p)) && (!s || `${p.name} ${p.sku} ${p.supplier}`.toLowerCase().includes(s))).sort((a, b) => Number(isLow(b)) - Number(isLow(a)) || a.name.localeCompare(b.name))
  }, [w.parts, q, show])
  const save = () => downloadCsv('callout-parts.csv', [['Part', 'Number', 'Supplier', 'Warehouse', 'Vans', 'On hand', 'Reorder at', 'Cost'], ...rows.map((p) => [p.name, p.sku, p.supplier, p.stock[WAREHOUSE] ?? 0, inVans(p), onHand(p), p.reorderAt, p.cost])])
  return <>
    <div className="bar"><SearchField value={q} onChange={setQ} placeholder="Search parts" /><Segmented label="Show" value={show} onChange={setShow} options={[{ id: 'all', label: 'All parts' }, { id: 'low', label: 'Running low' }]} /><span className="grow" />{can('export') ? <Button icon={Download} onClick={save}>Export</Button> : null}</div>
    <div className="panel tbl-wrap">{rows.length === 0 ? <Empty title="No parts match" action={<Button onClick={() => { setQ(''); setShow('all') }}>Show all parts</Button>} /> : (
      <table className="tbl"><thead><tr><th>Part</th><th className="hide-s">Supplier</th><th className="num hide-s">Warehouse</th><th className="num hide-s">Vans</th><th className="num">On hand</th><th>Stock</th><th className="num hide-s">Value</th><th><span className="sr">Order</span></th></tr></thead>
        <tbody>{rows.map((p) => { const n = onHand(p), coming = onOrder(w, p.id), low = isLow(p); return (
          <tr key={p.id} style={{ height: 58 }}>
            <td>{edit ? <button type="button" className="cell-name" onClick={() => openLayer({ type: 'part', id: p.id })}><span className="strong">{p.name}</span><small>{p.sku}</small></button> : <span className="cell-name"><span className="strong">{p.name}</span><small>{p.sku}</small></span>}</td>
            <td className="muted hide-s">{p.supplier}</td><td className="num hide-s">{p.stock[WAREHOUSE] ?? 0}</td><td className="num hide-s">{inVans(p)}</td><td className="num strong">{n}</td>
            <td><span className="level" role="img" aria-label={`${n} on hand, reorder at ${p.reorderAt}`}><i className={low ? 'low' : undefined} style={{ width: `${Math.min(100, (n / Math.max(1, p.reorderAt * 3)) * 100)}%` }} /><b style={{ left: '33.33%' }} /></span><span className={low && !coming ? 'hot' : 'muted'}>{coming ? `${coming} on the way` : low ? 'Running low' : 'Enough'}</span></td>
            <td className="num muted hide-s">{money(n * p.cost)}</td>
            <td className="num" style={{ width: 1 }}>{edit && low && !coming ? <Button small onClick={() => openLayer({ type: 'order', partId: p.id })} aria-label={`Order ${p.name}`}>Order</Button> : null}</td>
          </tr>) })}</tbody></table>)}</div>
  </>
}

function Orders() {
  const w = useWorkspace()
  const navigate = useNavigate()
  const { can } = useAccess()
  const edit = can('stock')
  const rank: Record<Order['status'], number> = { review: 0, draft: 1, ordered: 2, received: 3, cancelled: 4 }
  const rows = w.orders.toSorted((a, b) => rank[a.status] - rank[b.status] || b.number.localeCompare(a.number))
  const when = (o: Order) => (o.status === 'ordered' ? `Due ${nearDate(o.expected!)}` : o.status === 'received' ? shortDate(o.received!) : shortDate(o.created))
  return (
    <div className="panel tbl-wrap">{rows.length === 0 ? <Empty title="No orders yet">Order a part that is running low and it shows up here.</Empty> : (
      <table className="tbl"><thead><tr><th>Order</th><th className="hide-s">Parts</th><th className="hide-s">Ordered by</th><th>Status</th><th>Date</th><th className="num">Total</th><th><span className="sr">Actions</span></th></tr></thead>
        <tbody>{rows.map((o) => { const units = sum(o.lines, (l) => l.qty); return (
          <tr key={o.number} style={{ height: 58 }}>
            <td><span className="cell-name"><span className="strong">{o.number}</span><small>{o.supplier}</small></span></td>
            <td className="muted hide-s">{w.parts.find((p) => p.id === o.lines[0]?.partId)?.name ?? 'Part'}{o.lines.length > 1 ? ` and ${o.lines.length - 1} more` : ''}, {units} {plural(units, 'unit')}</td>
            <td className="muted hide-s">{o.by}</td>
            <td className={o.status === 'review' || (o.status === 'draft' && o.review) ? 'hot' : o.status === 'received' ? 'good' : undefined}>{o.status === 'draft' && o.review?.decision === 'returned' ? 'Sent back' : orderStatus[o.status]}</td>
            <td className="muted">{when(o)}</td><td className="num strong">{money(orderTotal(o))}</td>
            <td style={{ width: 1 }}><span className="row" style={{ justifyContent: 'flex-end' }}>
              {o.status === 'review' ? <Button small onClick={() => navigate(`/approvals/${o.number}`)}>See request</Button> : null}
              {edit && o.status === 'ordered' ? <Button small onClick={() => act(`${o.number} received`, () => receiveOrder(o.number), `${units} ${plural(units, 'unit')} added to the warehouse`)}>Receive</Button> : null}
              {edit && o.status === 'draft' ? <Button small icon={Pencil} onClick={() => openLayer({ type: 'order', number: o.number })}>Edit</Button> : null}
              {edit && (o.status === 'ordered' || o.status === 'draft') ? <Menu trigger={<IconButton icon={Ellipsis} label={`More for ${o.number}`} small variant="ghost" tip={false} />} items={[{ label: 'Cancel order', icon: X, danger: true, onSelect: () => openLayer({ type: 'confirm', title: `Cancel ${o.number}?`, body: `${o.supplier} will not deliver these ${units} ${plural(units, 'unit')}.`, action: 'Cancel order', onConfirm: () => act(`${o.number} cancelled`, () => cancelOrder(o.number)) }) }]} /> : null}
            </span></td>
          </tr>) })}</tbody></table>)}</div>
  )
}

export default function Stock() {
  const w = useWorkspace()
  const { tab } = useParams()
  const navigate = useNavigate()
  const { can } = useAccess()
  const low = needsOrder(w).length
  const view = tab === 'orders' ? 'orders' : 'parts'
  return (
    <div className="page">
      <div className="page-head">
        <Headline fact={`${money(stockValue(w))} of parts on hand.`} rest={low ? `${cap(count(low, 'part'))} ${isAre(low)} running low with nothing on order.` : 'Nothing needs ordering.'} />
        <div className="tools"><Segmented label="View" value={view} onChange={(v) => navigate(v === 'orders' ? '/stock/orders' : '/stock')} options={[{ id: 'parts', label: 'Parts' }, { id: 'orders', label: 'Orders' }]} />{can('stock') ? view === 'parts' ? <Button icon={Plus} onClick={() => openLayer({ type: 'part' })}>Add part</Button> : <Button icon={Plus} onClick={() => openLayer({ type: 'order' })}>New order</Button> : null}</div>
      </div>
      {view === 'parts' ? <Parts /> : <Orders />}
    </div>
  )
}
