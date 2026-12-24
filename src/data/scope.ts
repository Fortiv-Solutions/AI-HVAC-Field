import type { Workspace } from './types'
import { usePrefs, useWorkspace } from './store'

const cache = new WeakMap<Workspace, Map<string, Workspace>>()

/** The same workspace with only one branch's customers and their records. */
export function inBranch(w: Workspace, branch: string): Workspace {
  if (branch === 'all' || !w.branches.some((b) => b.id === branch)) return w
  const seen = cache.get(w) ?? new Map<string, Workspace>()
  cache.set(w, seen)
  const hit = seen.get(branch)
  if (hit) return hit
  const customers = w.customers.filter((c) => c.branchId === branch)
  const ids = new Set(customers.map((c) => c.id))
  const jobs = w.jobs.filter((j) => ids.has(j.customerId))
  const jobIds = new Set(jobs.map((j) => j.id))
  const next = { ...w, customers, jobs, quotes: w.quotes.filter((q) => jobIds.has(q.jobId)), invoices: w.invoices.filter((i) => jobIds.has(i.jobId)) }
  seen.set(branch, next)
  return next
}

/** What the chosen branch covers. Booking and conflict checks must use the full workspace, because technicians work for every branch. */
export const useScope = () => inBranch(useWorkspace(), usePrefs((s) => s.branch))
export function useBranch() {
  const { branches } = useWorkspace()
  const id = usePrefs((s) => s.branch)
  return branches.find((b) => b.id === id) ?? null
}
export const setBranch = (branch: string) => usePrefs.setState({ branch })
