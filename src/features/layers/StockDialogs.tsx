import { useState } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { act, closeLayer } from '@/app/ui-state'
import { movePart, saveOrder, savePart } from '@/data/actions'
import { needsApproval } from '@/data/access'
import { isLow, needsOrder, onHand, orderTotal, placeName, places, suggestedQty, WAREHOUSE } from '@/data/stock'
import { useWorkspace } from '@/data/store'
import type { OrderLine, Part } from '@/data/types'
import { count, money, uid } from '@/lib/format'
import { Button, Dialog, Field, IconButton, MoneyInput } from '@/ui/kit'

export function PartDialog({ id }: { id?: string }) {
  const w = useWorkspace()
  const saved = w.parts.find((p) => p.id === id)
  const [f, setF] = useState<Part>(() => saved ?? { id: '', name: '', sku: '', supplier: w.parts[0]?.supplier ?? '', cost: 0, reorderAt: 5, stock: {} })
  const [from, setFrom] = useState(WAREHOUSE)
  const [to, setTo] = useState(w.technicians.find((t) => t.active)?.id ?? WAREHOUSE)
  const [qty, setQty] = useState(1)
  const [tried, setTried] = useState(false)
  const set = (p: Partial<Part>) => setF((x) => ({ ...x, ...p }))
  const twin = w.parts.some((p) => p.id !== f.id && p.sku.toLowerCase() === f.sku.trim().toLowerCase())
  const err = { name: f.name.trim() ? undefined : 'Enter a name.', sku: !f.sku.trim() ? 'Enter a part number.' : twin ? 'Another part has this number.' : undefined }
  const save = () => {
    setTried(true)
    if (err.name || err.sku) return
    act(saved ? 'Part saved' : 'Part added', () => savePart({ ...f, name: f.name.trim(), sku: f.sku.trim(), supplier: f.supplier.trim(), id: f.id || uid('part') }), f.name.trim())
    closeLayer()
  }
  const have = saved?.stock[from] ?? 0
  const move = () => {
    if (!saved || from === to || qty < 1 || qty > have) return
    act(`${qty} moved to ${placeName(w, to)}`, () => movePart(saved.id, from, to, qty), saved.name)
    closeLayer()
  }
  return (
    <Dialog open onClose={closeLayer} title={saved ? saved.name : 'Add part'} description={saved ? `${saved.sku}, ${onHand(saved)} on hand` : undefined} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>{saved ? 'Save part' : 'Add part'}</Button></>}>
      <div className="grid2">
        <Field label="Name" error={tried ? err.name : undefined}>{(p) => <input {...p} value={f.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
        <Field label="Part number" error={tried ? err.sku : undefined}>{(p) => <input {...p} value={f.sku} onChange={(e) => set({ sku: e.target.value })} />}</Field>
      </div>
      <div className="grid3">
        <Field label="Supplier">{(p) => <><input {...p} list="suppliers" value={f.supplier} onChange={(e) => set({ supplier: e.target.value })} /><datalist id="suppliers">{[...new Set(w.parts.map((x) => x.supplier))].map((s) => <option key={s} value={s} />)}</datalist></>}</Field>
        <Field label="Cost in dollars">{(p) => <MoneyInput {...p} value={f.cost} onChange={(cost) => set({ cost })} />}</Field>
        <Field label="Reorder at">{(p) => <MoneyInput {...p} value={f.reorderAt} onChange={(reorderAt) => set({ reorderAt })} />}</Field>
      </div>
      <fieldset className="counts"><legend className="legend">Counted</legend>{places(w).map((x) => <Field key={x} label={placeName(w, x)}>{(p) => <MoneyInput {...p} value={f.stock[x] ?? 0} onChange={(n) => set({ stock: { ...f.stock, [x]: n } })} />}</Field>)}</fieldset>
      {saved ? (
        <fieldset className="move"><legend className="legend">Move some</legend>
          <MoneyInput className="input" aria-label="How many" value={qty} onChange={setQty} />
          <select className="input" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)}>{places(w).map((x) => <option key={x} value={x}>{placeName(w, x)} ({saved.stock[x] ?? 0})</option>)}</select>
          <span className="muted">to</span>
          <select className="input" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)}>{places(w).map((x) => <option key={x} value={x}>{placeName(w, x)}</option>)}</select>
          <Button disabled={from === to || qty < 1 || qty > have} onClick={move}>Move</Button>
          {qty > have ? <p className="field-error" role="alert">Only {have} there.</p> : null}
        </fieldset>
      ) : null}
    </Dialog>
  )
}

export function OrderDialog({ number, partId, supplier: from, lines: start }: { number?: string; partId?: string; supplier?: string; lines?: OrderLine[] }) {
  const w = useWorkspace()
  const saved = w.orders.find((o) => o.number === number)
  const suppliers = [...new Set(w.parts.map((p) => p.supplier))]
  const line = (p: Part): OrderLine => ({ partId: p.id, qty: suggestedQty(p), cost: p.cost })
  const lowFrom = (s: string) => needsOrder(w).filter((p) => p.supplier === s)
  const first = w.parts.find((p) => p.id === partId)
  const [supplier, setSupplier] = useState(saved?.supplier ?? from ?? first?.supplier ?? needsOrder(w)[0]?.supplier ?? suppliers[0])
  const [lines, setLines] = useState<OrderLine[]>(() => saved?.lines ?? start ?? (first ? [line(first)] : lowFrom(supplier).map(line)))
  const [note, setNote] = useState('')
  const total = orderTotal({ lines })
  const held = needsApproval('order', total)
  const mine = w.parts.filter((p) => p.supplier === supplier)
  const left = mine.filter((p) => !lines.some((l) => l.partId === p.id))
  const lowLeft = lowFrom(supplier).filter((p) => left.includes(p))
  const ok = lines.length > 0 && lines.every((l) => l.qty > 0)
  const set = (i: number, p: Partial<OrderLine>) => setLines(lines.map((l, k) => (k === i ? { ...l, ...p } : l)))
  const save = () => {
    if (!ok) return
    act(held ? 'Order sent for approval' : 'Order placed', () => saveOrder({ number, supplier, lines, note }), `${supplier}, ${money(total)}`)
    closeLayer()
  }
  return (
    <Dialog open onClose={closeLayer} size="wide" title={saved ? `Edit ${saved.number}` : 'New order'} description={saved?.review?.decision === 'returned' ? `Sent back: ${saved.review.reason}` : undefined}
      foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" disabled={!ok} onClick={save}>{held ? 'Send for approval' : 'Place order'}</Button></>}>
      <Field label="Supplier">{(p) => <select {...p} value={supplier} onChange={(e) => { setSupplier(e.target.value); setLines(lowFrom(e.target.value).map(line)) }}>{suppliers.map((s) => <option key={s}>{s}</option>)}</select>}</Field>
      <div className="lines">
        {lines.length === 0 ? <p className="muted">Nothing on this order yet. Add a part below.</p> : null}
        {lines.map((l, i) => { const p = w.parts.find((x) => x.id === l.partId); const name = p?.name ?? 'Part'; return (
          <div className="line" key={l.partId}>
            <span><span className="strong">{name}</span><small className={p && isLow(p) ? 'hot' : 'muted'}>{p ? `${onHand(p)} on hand, reorder at ${p.reorderAt}` : ''}</small></span>
            <MoneyInput className="input num line-detail" style={{ display: 'block' }} aria-label={`${name} quantity`} value={l.qty} onChange={(qty) => set(i, { qty })} />
            <span className="num line-sum">{money(l.qty * l.cost)}</span>
            <IconButton icon={Trash2} label={`Remove ${name}`} variant="ghost" small onClick={() => setLines(lines.filter((_, k) => k !== i))} />
          </div>) })}
        <div className="row wrap">
          <select className="input" style={{ width: 240 }} aria-label="Add a part" value="" disabled={!left.length} onChange={(e) => { const p = mine.find((x) => x.id === e.target.value); if (p) setLines([...lines, line(p)]) }}><option value="">{left.length ? 'Add a part' : 'Every part is on the order'}</option>{left.map((p) => <option key={p.id} value={p.id}>{p.name}, {money(p.cost)}</option>)}</select>
          {lowLeft.length ? <Button small variant="ghost" icon={Plus} onClick={() => setLines([...lines, ...lowLeft.map(line)])}>Add {count(lowLeft.length, 'low part')}</Button> : null}
        </div>
        <div className="lines-total"><span>Total</span><span>{money(total)}</span></div>
      </div>
      {held ? <Field label="Why is it needed?" hint={`Orders over ${money(w.rules.orderLimit)} need approval.`}>{(p) => <input {...p} value={note} placeholder="Two installs next week" onChange={(e) => setNote(e.target.value)} />}</Field> : null}
    </Dialog>
  )
}
