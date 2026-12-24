import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Link, Outlet, useLocation } from 'react-router'
import { Ellipsis, MessageSquareText, Plus, Search } from 'lucide-react'
import { toggleChat, useChat } from '@/ai/chat'
import { PRODUCT } from '@/data/config'
import { useAccess } from '@/data/access'
import { usePrefs } from '@/data/store'
import { Avatar, Button, Dialog, ErrorBoundary, PageSkeleton } from '@/ui/kit'
import { cx } from '@/lib/format'
import { SceneDefs } from '@/scene/Building'
import { Layers } from '@/features/layers/Layers'
import { JobPanel } from '@/features/layers/JobPanel'
import { useNav } from './nav'
import { Notifications } from './Notifications'
import { useShortcuts } from './shortcuts'
import { BranchSwitch, SETTINGS, SideLink, Sidebar, UserMenu } from './Sidebar'
import { openLayer } from './ui-state'

const Assistant = lazy(() => import('@/features/assistant/Assistant').then((m) => ({ default: m.Assistant })))

function useMedia(query: string) {
  const [on, setOn] = useState(() => matchMedia(query).matches)
  useEffect(() => {
    const m = matchMedia(query), f = () => setOn(m.matches)
    f()
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [query])
  return on
}

function useTheme() {
  const theme = usePrefs((s) => s.theme)
  const system = useMedia('(prefers-color-scheme: dark)')
  const shown = theme === 'system' ? (system ? 'dark' : 'light') : theme
  useEffect(() => {
    document.documentElement.dataset.theme = shown
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', shown === 'dark' ? '#09090b' : '#ffffff')
  }, [shown])
  return shown
}

const TABS = ['/today', '/schedule', '/pipeline', '/customers']

export function Shell() {
  const groups = useNav()
  const collapsed = usePrefs((s) => s.collapsed)
  const { me } = useAccess()
  const theme = useTheme()
  const { pathname } = useLocation()
  const [more, setMore] = useState(false)
  const asking = useChat((s) => s.open)
  /* On a phone the assistant covers the page, so nothing behind it can be reached. */
  const covered = useMedia('(max-width: 820px)') && asking
  const [storageFull, setStorageFull] = useState(false)
  const all = useMemo(() => groups.flatMap((g) => g.items), [groups])
  useShortcuts(all)

  useEffect(() => {
    const full = () => setStorageFull(true)
    window.addEventListener('callout:storage-full', full)
    return () => window.removeEventListener('callout:storage-full', full)
  }, [])
  const current = [...all, SETTINGS].find((i) => pathname.startsWith(i.to))?.label ?? ''
  useEffect(() => {
    document.title = current ? `${current} · ${PRODUCT}` : PRODUCT
    document.getElementById('main')?.scrollTo(0, 0)
  }, [current])

  const tabs = TABS.map((to) => all.find((i) => i.to === to)!)
  const rest = [...all.filter((i) => !tabs.includes(i)), SETTINGS]
  return (
    <div className={cx('app', collapsed && 'is-collapsed', asking && 'has-ask')}>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus() }}>Skip to content</a>
      <SceneDefs />
      <Sidebar groups={groups} theme={theme} />
      <header className="top" inert={covered}>
        <BranchSwitch />
        <button type="button" className="top-btn top-search" aria-label="Search everything" onClick={() => openLayer({ type: 'palette' })}><Search size={16} strokeWidth={1.75} /><span className="truncate">Search everything</span><span className="kbd">Ctrl K</span></button>
        <button type="button" className={cx('top-btn top-ask', asking && 'is-on')} aria-label="Assistant" aria-expanded={asking} onClick={() => toggleChat()}><MessageSquareText size={16} strokeWidth={1.75} /><span>Assistant</span><span className="kbd">Ctrl J</span></button>
        <Notifications />
        <Button variant="primary" className="top-new" aria-label="New job" onClick={() => openLayer({ type: 'newJob' })}><Plus size={16} /><span>New job</span></Button>
        <UserMenu theme={theme}><button type="button" className="top-user" aria-label={`${me.name}, account menu`}><Avatar name={me.name} tone={me.tone} size={34} /></button></UserMenu>
      </header>
      <main className="main" id="main" tabIndex={-1} inert={covered} style={{ outline: 'none' }}>
        {storageFull ? <div className="banner" role="alert">This browser has no room left, so new changes will be lost when you close the tab.<button type="button" className="link" onClick={() => setStorageFull(false)}>Dismiss</button></div> : null}
        <ErrorBoundary resetKey={pathname}><Suspense fallback={<PageSkeleton />}><Outlet /></Suspense></ErrorBoundary>
      </main>
      <nav className="tabs" aria-label="Main" inert={covered}>
        {tabs.map((i) => { const Icon = i.icon; const on = pathname.startsWith(i.to); return <Link key={i.to} to={i.to} className={on ? 'active' : ''} aria-current={on ? 'page' : undefined}><Icon size={20} strokeWidth={1.7} />{i.label}</Link> })}
        <button type="button" className={cx(rest.some((i) => i.label === current) && 'active')} onClick={() => setMore(true)}><Ellipsis size={20} strokeWidth={1.7} />More</button>
      </nav>
      <Dialog open={more} onClose={() => setMore(false)} title="More" size="slim">
        <div className="more-list" onClick={() => setMore(false)}>{rest.map((i) => <SideLink key={i.to} item={i} />)}</div>
      </Dialog>
      {asking ? <Suspense fallback={<aside className="ask" aria-label="Assistant" aria-busy="true" />}><Assistant /></Suspense> : null}
      <Layers />
      <JobPanel />
    </div>
  )
}
