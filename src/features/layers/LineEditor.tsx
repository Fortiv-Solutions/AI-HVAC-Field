import { Plus, Trash2 } from 'lucide-react'
import type { Line } from '@/data/types'
import { linesTotal } from '@/data/select'
import { useWorkspace } from '@/data/store'
import { money, uid } from '@/lib/format'
import { Button, IconButton, Menu, MoneyInput } from '@/ui/kit'

export const linesValid = (lines: Line[]) => lines.length > 0 && lines.every((l) => l.label.trim() !== '') && linesTotal(lines) > 0

export function LineEditor({ lines, onChange, showErrors }: { lines: Line[]; onChange: (l: Line[]) => void; showErrors: boolean }) {
  const { jobTypes, company } = useWorkspace()
  const set = (id: string, p: Partial<Line>) => onChange(lines.map((l) => (l.id === id ? { ...l, ...p } : l)))
  const add = (label: string, amount: number, detail?: string) => onChange([...lines, { id: uid('l'), label, amount, detail }])
  return (
    <div className="lines">
      {lines.map((l, i) => (
        <div className="line" key={l.id}>
          <input className="input" aria-label={`Item ${i + 1}`} placeholder="Item" value={l.label} aria-invalid={showErrors && !l.label.trim() ? true : undefined} onChange={(e) => set(l.id, { label: e.target.value })} />
          <input className="input line-detail" aria-label={`Item ${i + 1} quantity`} placeholder="Quantity" value={l.detail ?? ''} onChange={(e) => set(l.id, { detail: e.target.value })} />
          <MoneyInput className="input num" aria-label={`Item ${i + 1} amount`} value={l.amount} onChange={(amount) => set(l.id, { amount })} />
          <IconButton icon={Trash2} label={`Remove item ${i + 1}`} variant="ghost" small onClick={() => onChange(lines.filter((x) => x.id !== l.id))} />
        </div>
      ))}
      {showErrors && !linesValid(lines) ? <p className="field-error" role="alert">{lines.length ? 'Name every item and give the total a price above zero.' : 'Add at least one item.'}</p> : null}
      <div className="row wrap">
        <Button small icon={Plus} onClick={() => add('', 0)}>Add item</Button>
        <Button small variant="ghost" onClick={() => add('Labor', company.labourRate, '1 hour')}>Add an hour of labor</Button>
        <Menu align="start" trigger={<Button small variant="ghost">From price list</Button>} items={jobTypes.slice(0, 14).map((t) => ({ label: `${t.name}, ${money(t.price)}`, onSelect: () => add(t.name, t.price) }))} />
      </div>
      <div className="lines-total"><span>Total</span><span>{money(linesTotal(lines))}</span></div>
    </div>
  )
}
