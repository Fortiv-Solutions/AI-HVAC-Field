import { useEffect } from 'react'
import { useNavigate } from 'react-router'
import { toggleChat } from '@/ai/chat'
import { usePrefs } from '@/data/store'
import type { NavItem } from './nav'
import { openLayer } from './ui-state'

const busy = (e: KeyboardEvent) =>
  (e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName))) || !!document.querySelector('[role="dialog"], [role="menu"]')

/** Ctrl K and Ctrl J always work. The single keys can be turned off in Settings, Appearance. */
export function useShortcuts(items: NavItem[]) {
  const navigate = useNavigate()
  const on = usePrefs((s) => s.shortcuts)
  useEffect(() => {
    let waiting = 0
    const keys = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase()
      if ((e.metaKey || e.ctrlKey) && k === 'k') { e.preventDefault(); openLayer({ type: 'palette' }); return }
      if ((e.metaKey || e.ctrlKey) && k === 'j') { e.preventDefault(); if (!document.querySelector('[role="dialog"]')) toggleChat(); return }
      if (!on || e.metaKey || e.ctrlKey || e.altKey || busy(e)) return
      if (Date.now() < waiting) {
        waiting = 0
        const to = items.find((i) => i.key === k)?.to
        if (to) { e.preventDefault(); navigate(to) }
        return
      }
      const run: Record<string, () => void> = {
        g: () => { waiting = Date.now() + 1200 },
        n: () => openLayer({ type: 'newJob' }),
        '/': () => openLayer({ type: 'palette' }),
        '?': () => openLayer({ type: 'shortcuts' }),
        '[': () => usePrefs.setState((s) => ({ collapsed: !s.collapsed })),
      }
      if (run[k]) { e.preventDefault(); run[k]() }
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [items, navigate, on])
}
