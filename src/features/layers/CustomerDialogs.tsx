import { useState } from 'react'
import { useNavigate } from 'react-router'
import { act, closeLayer } from '@/app/ui-state'
import { createCustomer, saveEquipment, setPlan, updateCustomer, type CustomerInput } from '@/data/actions'
import { equipmentTypes } from '@/data/config'
import { useBranch } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import type { BuildingKind, EquipmentType } from '@/data/types'
import { TODAY } from '@/lib/dates'
import { Button, Dialog, Field, Segmented } from '@/ui/kit'

export function CustomerDialog({ id }: { id?: string }) {
  const w = useWorkspace()
  const navigate = useNavigate()
  const branch = useBranch()
  const c = w.customers.find((x) => x.id === id)
  const [f, setF] = useState<CustomerInput>(() => c ? { name: c.name, branchId: c.branchId, kind: c.kind, phone: c.phone, email: c.email, address: c.address, access: c.access, planId: c.planId } : { name: '', branchId: (branch ?? w.branches[0]).id, kind: 'house', phone: '', email: '', address: '', access: '', planId: null })
  const [tried, setTried] = useState(false)
  const set = (p: Partial<CustomerInput>) => setF((x) => ({ ...x, ...p }))
  const twin = !c && w.customers.some((x) => x.name.toLowerCase() === f.name.trim().toLowerCase())
  const err = {
    name: !f.name.trim() ? 'Enter a name.' : twin ? 'There is already a customer with this name.' : undefined,
    phone: f.phone.replace(/\D/g, '').length < 10 ? 'Enter a phone number with ten digits.' : undefined,
    email: f.email && !/^\S+@\S+\.\S+$/.test(f.email) ? 'Check the email address.' : undefined,
    address: !f.address.trim() ? 'Enter the address technicians should drive to.' : undefined,
  }
  const show = (k: keyof typeof err) => (tried ? err[k] : undefined)
  const save = () => {
    setTried(true)
    if (Object.values(err).some(Boolean)) return
    const clean = { ...f, name: f.name.trim(), address: f.address.trim() }
    if (c) act('Customer saved', () => { const { planId, ...rest } = clean; updateCustomer(c.id, rest); if (planId !== c.planId) setPlan(c.id, planId) })
    else { let nid = ''; act('Customer added', () => { nid = createCustomer(clean) }, clean.name); navigate(`/customers/${nid}`) }
    closeLayer()
  }
  return (
    <Dialog open onClose={closeLayer} title={c ? 'Edit customer' : 'New customer'} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>{c ? 'Save customer' : 'Add customer'}</Button></>}>
      <Field label="Name" error={show('name')}>{(p) => <input {...p} autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} />}</Field>
      <div className="grid2"><div className="field"><span className="legend">Building</span><div className="row"><Segmented<BuildingKind> label="Building" value={f.kind} onChange={(kind) => set({ kind })} options={[{ id: 'house', label: 'House' }, { id: 'shop', label: 'Shop' }, { id: 'tall', label: 'Block' }]} /></div></div>
        <Field label="Branch">{(p) => <select {...p} value={f.branchId} onChange={(e) => set({ branchId: e.target.value })}>{w.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>}</Field></div>
      <div className="grid2">
        <Field label="Phone" error={show('phone')}>{(p) => <input {...p} type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field>
        <Field label="Email" error={show('email')}>{(p) => <input {...p} type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />}</Field>
      </div>
      <Field label="Address" error={show('address')}>{(p) => <input {...p} value={f.address} onChange={(e) => set({ address: e.target.value })} />}</Field>
      <div className="grid2">
        <Field label="Getting in">{(p) => <input {...p} value={f.access} placeholder="Side gate, dog in the yard" onChange={(e) => set({ access: e.target.value })} />}</Field>
        <Field label="Service plan">{(p) => <select {...p} value={f.planId ?? ''} onChange={(e) => set({ planId: e.target.value || null })}><option value="">No plan</option>{w.plans.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}</Field>
      </div>
    </Dialog>
  )
}

export function EquipmentDialog({ customerId, id }: { customerId: string; id?: string }) {
  const c = useWorkspace().customers.find((x) => x.id === customerId)
  const e = c?.equipment.find((x) => x.id === id)
  const [type, setType] = useState<EquipmentType>(e?.type ?? (c?.kind === 'house' ? 'Gas furnace' : 'Rooftop unit'))
  const [installed, setInstalled] = useState(e?.installed ?? TODAY.slice(0, 7))
  const [model, setModel] = useState(e?.model ?? '')
  const bad = !/^\d{4}-\d{2}$/.test(installed) || installed > TODAY.slice(0, 7)
  const save = () => { if (bad) return; act(e ? 'Equipment saved' : `${type} added`, () => saveEquipment(customerId, { id: e?.id, type, installed, model: model.trim() })); closeLayer() }
  return (
    <Dialog open onClose={closeLayer} size="slim" title={e ? 'Edit equipment' : 'Add equipment'} description={c?.name} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>{e ? 'Save equipment' : 'Add equipment'}</Button></>}>
      <Field label="Type">{(p) => <select {...p} value={type} onChange={(ev) => setType(ev.target.value as EquipmentType)}>{equipmentTypes.map((t) => <option key={t}>{t}</option>)}</select>}</Field>
      <Field label="Installed" error={bad ? 'Pick a month up to today.' : undefined}>{(p) => <input {...p} type="month" max={TODAY.slice(0, 7)} value={installed} onChange={(ev) => setInstalled(ev.target.value)} />}</Field>
      <Field label="Model">{(p) => <input {...p} value={model} onChange={(ev) => setModel(ev.target.value)} />}</Field>
    </Dialog>
  )
}
