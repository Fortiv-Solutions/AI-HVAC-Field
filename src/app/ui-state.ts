import { create } from 'zustand'
import { toast } from 'sonner'
import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { needsApproval } from '@/data/access'
import { record } from '@/data/audit'
import { getWorkspace, useData } from '@/data/store'
import { linesTotal } from '@/data/select'
import type { Line, OrderLine } from '@/data/types'
import type { JobDraft } from '@/ai/types'

export type Layer =
  | { type: 'newJob'; customerId?: string; draft?: JobDraft }
  | { type: 'call'; customerId: string; jobId?: string }
  | { type: 'quote'; jobId?: string; customerId?: string }
  | { type: 'invoice'; number: string }
  | { type: 'customer'; id?: string }
  | { type: 'equipment'; customerId: string; id?: string }
  | { type: 'book'; jobId: string }
  | { type: 'visit'; customerId: string }
  | { type: 'plan'; customerId?: string }
  | { type: 'lose'; number: string }
  | { type: 'confirm'; title: string; body: string; action: string; onConfirm: () => void }
  | { type: 'part'; id?: string }
  | { type: 'order'; number?: string; partId?: string; supplier?: string; lines?: OrderLine[] }
  | { type: 'message'; about: 'invoice' | 'quote'; id: string; /** Words to start from */ text?: string }
  | { type: 'sendBack'; kind: 'quote' | 'order'; id: string }
  | { type: 'shortcuts' }
  | { type: 'palette' }

export const useLayer = create<{ layer: Layer | null }>(() => ({ layer: null }))
export const openLayer = (layer: Layer) => useLayer.setState({ layer })
export const closeLayer = () => useLayer.setState({ layer: null })

/** Runs a change, says what happened, writes it to the activity record and offers one step back. */
export function act(message: string, run: () => void, description?: string, by?: string, onUndo?: () => void) {
  const before = getWorkspace()
  run()
  if (before === getWorkspace()) return
  record(before, message, { by })
  const after = getWorkspace()
  toast.success(message, {
    description,
    action: {
      label: 'Undo',
      onClick: () => {
        if (getWorkspace() !== after) { toast.error('Something changed since then, so this can no longer be undone.'); return }
        /* The record keeps both the change and its undoing. */
        useData.setState({ w: { ...before, activity: [{ ...after.activity[0], id: `${after.activity[0].id}-undo`, key: undefined, text: `Undone: ${message}` }, ...after.activity] } })
        onUndo?.()
        toast('Undone')
      },
    },
  })
}

/** Sending waits briefly like a real request, and fails clearly when offline. */
export function useSend() {
  const [busy, setBusy] = useState<string | null>(null)
  const send = async (key: string, message: string, run: () => void, description?: string) => {
    if (busy) return
    setBusy(key)
    await new Promise((r) => setTimeout(r, 450))
    setBusy(null)
    if (!navigator.onLine) {
      toast.error('You are offline, so nothing was sent.', { action: { label: 'Try again', onClick: () => void send(key, message, run, description) } })
      return
    }
    act(message, run, description)
  }
  return { busy, send }
}

/** Sending a quote over the limit asks for approval first, and every button says so the same way. */
export const quoteSend = (lines: Line[]) => {
  const held = needsApproval('quote', linesTotal(lines))
  return { held, label: held ? 'Send for approval' : 'Send quote', done: held ? 'Quote sent for approval' : 'Quote sent' }
}

/** The job panel lives in the address, so it can be linked to and closed with Back. */
export function useJobPanel() {
  const [params, setParams] = useSearchParams()
  return {
    jobId: params.get('job'),
    openJob: (id: string) => setParams((p) => { const n = new URLSearchParams(p); n.set('job', id); return n }),
    closeJob: () => setParams((p) => { const n = new URLSearchParams(p); n.delete('job'); return n }, { replace: true }),
  }
}
