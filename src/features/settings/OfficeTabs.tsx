import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { act } from '@/app/ui-state'
import { isLastAdmin, removeBranch, removePerson, saveBranch, savePerson, saveRole, saveRules } from '@/data/actions'
import { approvers, useAccess } from '@/data/access'
import { PERMISSIONS } from '@/data/config'
import { useWorkspace } from '@/data/store'
import type { Branch, Permission, Person, Role } from '@/data/types'
import { money, plural, uid } from '@/lib/format'
import { Avatar, Button, Dialog, Field, IconButton, MoneyInput } from '@/ui/kit'

export function BranchesTab() {
  const w = useWorkspace()
  const [edit, setEdit] = useState<Branch | null>(null)
  const [tried, setTried] = useState(false)
  const size = (id: string) => w.customers.filter((c) => c.branchId === id).length
  const start = (b?: Branch) => { setTried(false); setEdit(b ?? { id: '', name: '', address: '', phone: '' }) }
  const save = () => { setTried(true); if (!edit?.name.trim()) return; act(edit.id ? 'Branch saved' : 'Branch added', () => saveBranch({ ...edit, name: edit.name.trim(), id: edit.id || uid('b') }), edit.name.trim()); setEdit(null) }
  return (
    <div>
      {w.branches.map((b) => <div className="set-row" key={b.id}><div><span className="strong">{b.name}</span><p>{[b.address, `${size(b.id)} ${plural(size(b.id), 'customer')}`].filter(Boolean).join(', ')}</p></div><IconButton icon={Pencil} label={`Edit ${b.name}`} small variant="ghost" onClick={() => start(b)} /></div>)}
      <Button icon={Plus} style={{ marginTop: 18 }} onClick={() => start()}>Add branch</Button>
      {edit ? <Dialog open onClose={() => setEdit(null)} size="slim" title={edit.id ? 'Edit branch' : 'Add branch'} foot={<>{edit.id && !size(edit.id) && w.branches.length > 1 ? <Button variant="danger" icon={Trash2} onClick={() => { act('Branch removed', () => removeBranch(edit.id), edit.name); setEdit(null) }}>Remove</Button> : null}<span className="grow" /><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>{edit.id ? 'Save branch' : 'Add branch'}</Button></>}>
        <Field label="Name" error={tried && !edit.name.trim() ? 'Enter a name.' : undefined}>{(p) => <input {...p} autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
        <Field label="Address">{(p) => <input {...p} value={edit.address} onChange={(e) => setEdit({ ...edit, address: e.target.value })} />}</Field>
        <Field label="Phone">{(p) => <input {...p} type="tel" value={edit.phone} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} />}</Field>
      </Dialog> : null}
    </div>
  )
}

export function AccessTab() {
  const w = useWorkspace()
  const { me } = useAccess()
  const [edit, setEdit] = useState<Person | null>(null)
  const [tried, setTried] = useState(false)
  const start = (p?: Person) => { setTried(false); setEdit(p ?? { id: '', name: '', email: '', roleId: w.roles[1]?.id ?? w.roles[0].id, tone: w.people.length % 6 }) }
  const err = { name: edit?.name.trim() ? undefined : 'Enter a name.', email: edit && /^\S+@\S+\.\S+$/.test(edit.email) ? undefined : 'Check the email address.' }
  const locked = !!edit?.id && isLastAdmin(w, edit.id)
  const save = () => { setTried(true); if (!edit || err.name || err.email) return; act(edit.id ? 'Person saved' : `${edit.name.trim()} added`, () => savePerson({ ...edit, name: edit.name.trim(), id: edit.id || uid('p') })); setEdit(null) }
  const flip = (r: Role, p: Permission) => act(`${r.name} role changed`, () => saveRole({ ...r, permissions: r.permissions.includes(p) ? r.permissions.filter((x) => x !== p) : [...r.permissions, p] }))
  return (
    <div className="stack" style={{ gap: 34 }}>
      <section>
        <div className="sec-head" style={{ marginBottom: 2 }}><h2>People</h2><span className="grow" /><Button small icon={Plus} onClick={() => start()}>Add person</Button></div>
        {w.people.map((p) => <div className="set-row" key={p.id}><span className="row" style={{ gap: 13 }}><Avatar name={p.name} tone={p.tone} size={36} /><span><span className="strong">{p.name}</span>{p.id === me.id ? <span className="muted"> (you)</span> : null}<p>{p.email}</p></span></span><span className="row"><span className="muted">{w.roles.find((r) => r.id === p.roleId)?.name}</span><IconButton icon={Pencil} label={`Edit ${p.name}`} small variant="ghost" onClick={() => start(p)} /></span></div>)}
      </section>
      <section>
        <div className="sec-head"><h2>What each role can do</h2></div>
        <div className="panel tbl-wrap"><table className="tbl roles"><thead><tr><th>Permission</th>{w.roles.map((r) => <th key={r.id}>{r.name}</th>)}</tr></thead>
          <tbody>{PERMISSIONS.map((p) => <tr key={p.id}><td><span className="cell-name"><span className="strong">{p.label}</span><small>{p.help}</small></span></td>{w.roles.map((r) => <td key={r.id}><label className="check"><input type="checkbox" aria-label={`${r.name}: ${p.label}`} checked={r.permissions.includes(p.id)} disabled={r.id === 'admin'} onChange={() => flip(r, p.id)} /></label></td>)}</tr>)}</tbody></table></div>
        <p className="field-hint" style={{ marginTop: 10 }}>Admin always has everything. Everyone can work with jobs, quotes, invoices and customers.</p>
      </section>
      {edit ? <Dialog open onClose={() => setEdit(null)} size="slim" title={edit.id ? 'Edit person' : 'Add person'} foot={<>{edit.id && edit.id !== me.id && !locked ? <Button variant="danger" icon={Trash2} onClick={() => { act(`${edit.name} removed`, () => removePerson(edit.id)); setEdit(null) }}>Remove</Button> : null}<span className="grow" /><Button variant="ghost" onClick={() => setEdit(null)}>Cancel</Button><Button variant="primary" onClick={save}>{edit.id ? 'Save person' : 'Add person'}</Button></>}>
        <Field label="Name" error={tried ? err.name : undefined}>{(p) => <input {...p} autoFocus value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} />}</Field>
        <Field label="Email" error={tried ? err.email : undefined}>{(p) => <input {...p} type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} />}</Field>
        <Field label="Role" hint={locked ? 'Someone must be able to change settings, so this stays.' : undefined}>{(p) => <select {...p} value={edit.roleId} disabled={locked} onChange={(e) => setEdit({ ...edit, roleId: e.target.value })}>{w.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select>}</Field>
      </Dialog> : null}
    </div>
  )
}

export function ApprovalsTab() {
  const w = useWorkspace()
  const [f, setF] = useState(w.rules)
  const dirty = f.quoteLimit !== w.rules.quoteLimit || f.orderLimit !== w.rules.orderLimit
  return (
    <form className="form" onSubmit={(e) => { e.preventDefault(); act('Approval limits saved', () => saveRules(f), `Quotes over ${money(f.quoteLimit)}, orders over ${money(f.orderLimit)}`) }}>
      <div className="grid2">
        <Field label="Quotes need approval over" hint="In dollars. They wait before the customer sees them.">{(p) => <MoneyInput {...p} value={f.quoteLimit} onChange={(quoteLimit) => setF({ ...f, quoteLimit })} />}</Field>
        <Field label="Parts orders need approval over" hint="In dollars. They wait before the supplier gets them.">{(p) => <MoneyInput {...p} value={f.orderLimit} onChange={(orderLimit) => setF({ ...f, orderLimit })} />}</Field>
      </div>
      <p className="ink2">{approvers(w).map((p) => p.name).join(', ')} can approve, and can send without asking. Change who in People and roles.</p>
      <div className="row"><Button type="submit" variant="primary" disabled={!dirty}>Save limits</Button>{dirty ? <Button variant="ghost" onClick={() => setF(w.rules)}>Discard</Button> : null}</div>
    </form>
  )
}
