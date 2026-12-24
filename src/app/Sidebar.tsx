import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { ChevronsUpDown, Keyboard, Moon, PanelLeft, Settings, Sun } from 'lucide-react'
import { PRODUCT } from '@/data/config'
import { useAccess } from '@/data/access'
import { setBranch, useBranch } from '@/data/scope'
import { usePrefs, useWorkspace } from '@/data/store'
import { cx, plural } from '@/lib/format'
import { Avatar, Count, IconButton, Menu, Tip } from '@/ui/kit'
import type { NavItem } from './nav'
import { openLayer } from './ui-state'

export const SETTINGS: NavItem = { to: '/settings', label: 'Settings', icon: Settings }

export const Mark = () => (
  <svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#17171a" stroke="var(--line-strong)" /><path d="M6 15.5 13 9l13 4.5v8L15 27l-9-5z" fill="#d9692a" /><path d="m6 15.5 7-6.5 13 4.5-10.5 6z" fill="#ffc094" /></svg>
)

/** Switches the whole app between branches. The same button heads the sidebar and the phone bar. */
export function BranchSwitch() {
  const w = useWorkspace()
  const branch = useBranch()
  const now = branch?.name ?? 'All branches'
  const size = (id: string) => { const n = w.customers.filter((c) => c.branchId === id).length; return `${n} ${plural(n, 'customer')}` }
  return (
    <Menu align="start" label="Show" trigger={
      <button type="button" className="switch" aria-label={`${w.company.name}, ${now}. Switch branch`}><Mark /><span className="side-text"><span className="strong truncate">{w.company.name}</span><small><span className="truncate">{now}</span><ChevronsUpDown size={12} /></small></span></button>
    } items={[
      { label: 'All branches', note: `${w.customers.length} customers`, checked: !branch, onSelect: () => setBranch('all') },
      ...w.branches.map((b) => ({ label: b.name, note: size(b.id), checked: b.id === branch?.id, onSelect: () => setBranch(b.id) })),
    ]} />
  )
}

export function UserMenu({ theme, children }: { theme: 'light' | 'dark'; children: ReactNode }) {
  const w = useWorkspace()
  const { me } = useAccess()
  const navigate = useNavigate()
  return (
    <Menu align="start" trigger={children} label={me.email} items={[
      { label: 'Settings', icon: Settings, onSelect: () => navigate('/settings') },
      { label: theme === 'dark' ? 'Light mode' : 'Dark mode', icon: theme === 'dark' ? Sun : Moon, onSelect: () => usePrefs.setState({ theme: theme === 'dark' ? 'light' : 'dark' }) },
      { label: 'Keyboard shortcuts', icon: Keyboard, onSelect: () => openLayer({ type: 'shortcuts' }) },
      'sep', { heading: 'View as' },
      ...w.people.map((p) => ({ label: p.name, note: w.roles.find((r) => r.id === p.roleId)?.name, checked: p.id === me.id, onSelect: () => usePrefs.setState({ userId: p.id }) })),
    ]} />
  )
}

export function SideLink({ item, collapsed }: { item: NavItem; collapsed?: boolean }) {
  const { pathname } = useLocation()
  const active = pathname === item.to || pathname.startsWith(`${item.to}/`)
  const Icon = item.icon
  const link = (
    <Link to={item.to} className={cx('side-link', active && 'active')} aria-current={active ? 'page' : undefined} aria-label={item.count ? `${item.label}, ${item.count}` : item.label}>
      <Icon size={17} strokeWidth={1.75} /><span className="side-text">{item.label}</span>{item.count ? <Count n={item.count} /> : null}
    </Link>
  )
  return collapsed ? <Tip text={item.count ? `${item.label}, ${item.count}` : item.label} side="right">{link}</Tip> : link
}

export function Sidebar({ groups, theme }: { groups: { title: string; items: NavItem[] }[]; theme: 'light' | 'dark' }) {
  const collapsed = usePrefs((s) => s.collapsed)
  const { me, role } = useAccess()
  const toggle = <IconButton icon={PanelLeft} small variant="ghost" className="side-toggle" label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!collapsed} onClick={() => usePrefs.setState({ collapsed: !collapsed })} />
  return (
    <aside className="side" aria-label={`${PRODUCT} sidebar`}>
      <div className="side-head"><BranchSwitch />{toggle}</div>
      <nav className="side-nav" aria-label="Main">
        {groups.map((g) => <div className="side-group" key={g.title}><p>{g.title}</p>{g.items.map((i) => <SideLink key={i.to} item={i} collapsed={collapsed} />)}</div>)}
      </nav>
      <div className="side-foot">
        <SideLink item={SETTINGS} collapsed={collapsed} />
        <UserMenu theme={theme}>
          <button type="button" className="side-user" aria-label={`${me.name}, account menu`}><Avatar name={me.name} tone={me.tone} size={28} /><span className="grow side-text truncate">{me.name}<small>{role?.name}</small></span><ChevronsUpDown size={14} className="side-text" /></button>
        </UserMenu>
      </div>
    </aside>
  )
}
