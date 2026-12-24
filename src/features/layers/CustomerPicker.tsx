import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { useWorkspace } from '@/data/store'
import { BuildingIcon } from '@/scene/Building'
import { Field, IconButton } from '@/ui/kit'

export interface Picked { id: string | null; newName: string }

/** Finds a customer, or takes a new name when nobody matches. */
export function CustomerPicker({ value, onChange, error, allowNew }: { value: Picked; onChange: (p: Picked) => void; error?: string; allowNew?: boolean }) {
  const customers = useWorkspace().customers
  const [q, setQ] = useState('')
  const hits = useMemo(() => {
    const s = q.trim().toLowerCase()
    return s ? customers.filter((c) => c.name.toLowerCase().includes(s) || c.address.toLowerCase().includes(s) || c.phone.includes(s)).slice(0, 6) : []
  }, [customers, q])
  const chosen = customers.find((c) => c.id === value.id)
  if (chosen || value.newName) {
    return (
      <div className="field">
        <span className="legend">Customer</span>
        <div className="row">
          <BuildingIcon kind={chosen?.kind ?? 'house'} heat="idle" size={34} />
          <div className="grow"><div className="strong truncate">{chosen?.name ?? value.newName}</div><div className="muted truncate">{chosen?.address ?? 'New customer'}</div></div>
          <IconButton icon={X} label="Change customer" small variant="ghost" tip={false} onClick={() => { setQ(''); onChange({ id: null, newName: '' }) }} />
        </div>
      </div>
    )
  }
  return (
    <div>
      <Field label="Customer" error={error}>{(p) => <input {...p} autoFocus autoComplete="off" placeholder="Name, street or phone" value={q} onChange={(e) => setQ(e.target.value)} />}</Field>
      {q.trim() ? (
        <div className="combo" style={{ marginTop: 6 }}>
          {hits.map((c) => <button key={c.id} type="button" onClick={() => onChange({ id: c.id, newName: '' })}><span>{c.name}</span><span className="muted truncate">{c.address}</span></button>)}
          {allowNew ? <button type="button" onClick={() => onChange({ id: null, newName: q.trim() })}><span>Add “{q.trim()}” as a new customer</span></button> : hits.length === 0 ? <p className="muted" style={{ padding: '8px 11px' }}>Nobody matches “{q.trim()}”.</p> : null}
        </div>
      ) : null}
    </div>
  )
}
