import type { Permission, Person, Workspace } from './types'
import { getWorkspace, usePrefs, useWorkspace } from './store'

/* There is no server, so roles shape what the interface offers. A real API must check them again. */
const personIn = (w: Workspace, id: string): Person => w.people.find((p) => p.id === id) ?? w.people[0]
const allows = (w: Workspace, p: Person, perm: Permission) => w.roles.find((r) => r.id === p.roleId)?.permissions.includes(perm) ?? false

export const currentPerson = () => personIn(getWorkspace(), usePrefs.getState().userId)
export const can = (perm: Permission) => allows(getWorkspace(), currentPerson(), perm)

export function useAccess() {
  const w = useWorkspace()
  const me = personIn(w, usePrefs((s) => s.userId))
  return { me, role: w.roles.find((r) => r.id === me.roleId), can: (perm: Permission) => allows(w, me, perm) }
}

export const approvers = (w: Workspace) => w.people.filter((p) => allows(w, p, 'approve'))

/** Over the limit, and the person asking cannot say yes themselves. */
export const needsApproval = (kind: 'quote' | 'order', total: number) => {
  const { rules } = getWorkspace()
  return total > (kind === 'quote' ? rules.quoteLimit : rules.orderLimit) && !can('approve')
}
