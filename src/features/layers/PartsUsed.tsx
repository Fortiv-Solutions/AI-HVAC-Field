import { useState } from 'react'
import { X } from 'lucide-react'
import { act } from '@/app/ui-state'
import { returnPart, usePartOnJob as putOnJob } from '@/data/actions'
import { placeName } from '@/data/stock'
import { useWorkspace } from '@/data/store'
import type { Job } from '@/data/types'
import { money, sum } from '@/lib/format'
import { Button, IconButton, MoneyInput } from '@/ui/kit'

/** Parts leave the technician's van the moment they go on a job, and go back if removed. */
export function PartsUsed({ job, by }: { job: Job; by?: string }) {
  const w = useWorkspace()
  const [partId, setPartId] = useState('')
  const [qty, setQty] = useState(1)
  const used = job.parts ?? []
  const van = job.techId ? w.parts.filter((p) => (p.stock[job.techId!] ?? 0) > 0) : []
  const part = van.find((p) => p.id === partId)
  const have = part?.stock[job.techId!] ?? 0
  const add = () => { if (part && qty > 0 && qty <= have) { act(`${part.name} added to the job`, () => putOnJob(job.id, part.id, qty), `From ${placeName(w, job.techId!)}`, by); setPartId(''); setQty(1) } }
  return (
    <>
      {used.map((u) => { const name = w.parts.find((p) => p.id === u.partId)?.name ?? 'Part'; return <div className="used" key={u.id}><span className="grow">{name} <span className="muted">×{u.qty}</span></span><span className="muted">{money(u.qty * u.cost)}</span><IconButton icon={X} label={`Remove ${name}`} small variant="ghost" tip={false} onClick={() => act(`${name} went back to the van`, () => returnPart(job.id, u.id), undefined, by)} /></div> })}
      {used.length > 1 ? <div className="used"><span className="grow muted">Parts cost</span><span className="strong">{money(sum(used, (u) => u.qty * u.cost))}</span><span style={{ width: 30 }} /></div> : null}
      {!job.techId ? <p className="muted">Book a technician first. Parts come from their van.</p> : van.length === 0 ? <p className="muted">{placeName(w, job.techId)} is empty.</p> : (
        <form className="note-form" onSubmit={(e) => { e.preventDefault(); add() }}>
          <select className="input" aria-label="Part" value={partId} onChange={(e) => setPartId(e.target.value)}><option value="">Add from {placeName(w, job.techId)}</option>{van.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.stock[job.techId!]})</option>)}</select>
          <MoneyInput className="input" style={{ width: 56 }} aria-label="Quantity" value={qty} onChange={setQty} />
          <Button type="submit" aria-label="Add part" disabled={!part || qty < 1 || qty > have}>Add</Button>
        </form>
      )}
      {part && qty > have ? <p className="field-error" role="alert" style={{ marginTop: 6 }}>Only {have} in {placeName(w, job.techId!)}.</p> : null}
    </>
  )
}
