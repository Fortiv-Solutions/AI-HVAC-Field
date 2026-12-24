import type { Line, OrderLine, Permission, Workspace } from '@/data/types'

export interface When { techId: string; date: string; start: number; end: number }

/** A job read out of someone's own words. `found` names the parts that came from the text. */
export interface JobDraft {
  customerId: string | null; newName: string; phone: string; address: string
  typeId: string; value?: number; urgent: boolean; note: string; booking: When | null; found: string[]
}

/** A change the assistant suggests. Nothing in here happens until a person approves it. */
export type Proposal =
  | ({ kind: 'assign'; jobId: string } & When)
  | ({ kind: 'visit'; customerId: string } & When)
  | { kind: 'remind' | 'followUp'; number: string; message?: string }
  | { kind: 'sendInvoice' | 'markPaid'; number: string }
  | { kind: 'order'; supplier: string; lines: OrderLine[]; note?: string }
  | { kind: 'job'; draft: JobDraft }
  | { kind: 'quote'; customerId: string; jobId?: string; typeId: string; title: string; lines: Line[] }

export interface Row { title: string; note?: string; value?: string; hot?: boolean; to: string }
export interface Reply { text: string; rows?: Row[]; proposals?: Proposal[]; /** Good next questions */ ask?: string[]; /** The customer this was about, so "remind them" works next */ about?: string }

/** What the assistant may see: the chosen branch, plus everyone's diary for booking. */
export interface Ctx { w: Workspace; full: Workspace; can: (p: Permission) => boolean; about?: string }
