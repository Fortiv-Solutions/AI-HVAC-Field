import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Bell } from 'lucide-react'
import { useAccess } from '@/data/access'
import { notices } from '@/data/notices'
import { useScope } from '@/data/scope'
import { usePrefs, useWorkspace } from '@/data/store'
import { cx } from '@/lib/format'
import { Button, Popover } from '@/ui/kit'

export function Notifications() {
  const full = useWorkspace(), scope = useScope()
  const { me, can } = useAccess()
  const read = usePrefs((s) => s.read)
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const approves = can('approve'), stock = can('stock')
  const list = useMemo(() => notices(scope, full, { name: me.name, approves, stock }), [scope, full, me.name, approves, stock])
  const key = (id: string) => `${me.id}:${id}`
  const seen = new Set(read)
  const fresh = list.filter((n) => !seen.has(key(n.id)))
  const old = list.filter((n) => seen.has(key(n.id)))
  /* Only ids that still exist are kept, so the list cannot grow without end. */
  const mark = (ids: string[]) => usePrefs.setState((s) => ({ read: [...new Set([...s.read.filter((r) => !r.startsWith(`${me.id}:`) || list.some((n) => key(n.id) === r)), ...ids.map(key)])] }))
  const label = fresh.length ? `Notifications, ${fresh.length} new` : 'Notifications'
  const group = (title: string, items: typeof list) => items.length ? (
    <section aria-label={title}>
      <h3>{title}</h3>
      {items.map((n) => (
        <button key={n.id} type="button" className={cx('notice', seen.has(key(n.id)) && 'is-read')} onClick={() => { mark([n.id]); setOpen(false); navigate(n.to) }}>
          <i className={n.hot ? 'dot hot' : 'dot'} /><span><span className="strong">{n.title}</span><small>{n.body}</small></span>
        </button>
      ))}
    </section>
  ) : null
  return (
    <Popover open={open} onOpenChange={setOpen} label="Notifications" trigger={
      <button type="button" className="bell" aria-label={label} title="Notifications"><Bell size={17} strokeWidth={1.75} />{fresh.length ? <b aria-hidden="true">{fresh.length}</b> : null}</button>
    }>
      <div className="popover-head"><h2>Notifications</h2>{fresh.length ? <Button small variant="ghost" onClick={() => mark(fresh.map((n) => n.id))}>Mark all read</Button> : null}</div>
      <div className="popover-body">
        {list.length === 0 ? <p className="muted" style={{ padding: '8px 18px 22px' }}>Nothing needs you right now.</p> : null}
        {group('New', fresh)}{group('Seen', old)}
      </div>
    </Popover>
  )
}
