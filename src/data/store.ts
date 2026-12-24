import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import type { Workspace } from './types'
import { createWorkspace } from './seed'
import { withOffice } from './seed-office'

interface DataState { w: Workspace }

/* Writing the workspace is batched so typing never waits on storage. */
const batched = (): StateStorage => {
  let timer: ReturnType<typeof setTimeout> | undefined
  let pending: [string, string] | null = null
  const flush = () => {
    if (!pending) return
    try {
      localStorage.setItem(...pending)
    } catch {
      window.dispatchEvent(new Event('callout:storage-full'))
    }
    pending = null
  }
  if (typeof window !== 'undefined') window.addEventListener('pagehide', flush)
  return {
    getItem: (k) => localStorage.getItem(k),
    setItem: (k, v) => { pending = [k, v]; clearTimeout(timer); timer = setTimeout(flush, 150) },
    removeItem: (k) => { pending = null; localStorage.removeItem(k) },
  }
}

const hasStorage = typeof localStorage !== 'undefined'

export const useData = create<DataState>()(
  hasStorage
    ? persist((): DataState => ({ w: createWorkspace() }), { name: 'callout-data', version: 2, storage: createJSONStorage(batched), migrate: (old) => ({ w: withOffice((old as DataState).w) }) })
    : (): DataState => ({ w: createWorkspace() }),
)
export const useWorkspace = () => useData((s) => s.w)
export const getWorkspace = () => useData.getState().w
export const setWorkspace = (f: (w: Workspace) => Workspace) => useData.setState((s) => ({ w: f(s.w) }))
export const resetWorkspace = () => useData.setState({ w: createWorkspace() })

export type Theme = 'light' | 'dark' | 'system'
interface Prefs { theme: Theme; collapsed: boolean; shortcuts: boolean; userId: string; /** 'all' or a branch id */ branch: string; /** Notifications already seen */ read: string[] }
const prefs = (): Prefs => ({ theme: 'light', collapsed: false, shortcuts: true, userId: 'nora', branch: 'all', read: [] })
export const usePrefs = create<Prefs>()(hasStorage ? persist(prefs, {
  name: 'callout-prefs', version: 1,
  /* Light became the default in version 1, so an older saved theme is dropped. */
  migrate: (old) => ({ ...prefs(), collapsed: (old as Partial<Prefs> | undefined)?.collapsed ?? false }),
}) : prefs)
