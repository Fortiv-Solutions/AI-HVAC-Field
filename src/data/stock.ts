import type { Order, Part, Workspace } from './types'
import { sum } from '@/lib/format'

export const WAREHOUSE = 'warehouse'
export const placeName = (w: Workspace, id: string) => {
  const t = w.technicians.find((x) => x.id === id)
  return t ? `${t.name.split(' ')[0]}’s van` : 'Warehouse'
}
export const places = (w: Workspace) => [WAREHOUSE, ...w.technicians.map((t) => t.id)]
export const onHand = (p: Part) => sum(Object.values(p.stock), (n) => n)
export const inVans = (p: Part) => onHand(p) - (p.stock[WAREHOUSE] ?? 0)
export const onOrder = (w: Workspace, partId: string) => sum(w.orders.filter((o) => o.status === 'ordered'), (o) => sum(o.lines.filter((l) => l.partId === partId), (l) => l.qty))
export const isLow = (p: Part) => onHand(p) <= p.reorderAt
/** Low, with nothing on the way. */
export const needsOrder = (w: Workspace) => w.parts.filter((p) => isLow(p) && !onOrder(w, p.id))
/** Enough to get back to twice the reorder point. */
export const suggestedQty = (p: Part) => Math.max(1, p.reorderAt * 2 - onHand(p))
export const orderTotal = (o: Pick<Order, 'lines'>) => sum(o.lines, (l) => l.qty * l.cost)
export const stockValue = (w: Workspace) => sum(w.parts, (p) => onHand(p) * p.cost)
export const orderStatus: Record<Order['status'], string> = { draft: 'Draft', review: 'Waiting for approval', ordered: 'On the way', received: 'Received', cancelled: 'Cancelled' }
