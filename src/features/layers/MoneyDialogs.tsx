import { useState } from 'react'
import { act, closeLayer, quoteSend, useSend } from '@/app/ui-state'
import { createJob, saveInvoiceLines, saveQuote } from '@/data/actions'
import { splitLines } from '@/data/seed'
import { useWorkspace } from '@/data/store'
import type { Line } from '@/data/types'
import { money } from '@/lib/format'
import { Button, Dialog, Field } from '@/ui/kit'
import { CustomerPicker, type Picked } from './CustomerPicker'
import { LineEditor, linesValid } from './LineEditor'

/** Writes a new quote or changes one. A quote without a job creates its lead first. */
export function QuoteEditor({ jobId, customerId }: { jobId?: string; customerId?: string }) {
  const w = useWorkspace()
  const job = w.jobs.find((j) => j.id === jobId)
  const existing = w.quotes.find((q) => q.jobId === jobId)
  const customer = w.customers.find((c) => c.id === job?.customerId)
  const [who, setWho] = useState<Picked>({ id: customerId ?? null, newName: '' })
  const [title, setTitle] = useState(job?.title ?? '')
  const [lines, setLines] = useState<Line[]>(() => existing?.lines ?? (job ? splitLines(job.title, job.value, w.company.labourRate) : [{ id: 'l1', label: '', amount: 0 }]))
  const [tried, setTried] = useState(false)
  const [note, setNote] = useState(existing?.review?.decision ? '' : existing?.review?.note ?? '')
  const { busy, send } = useSend()
  const sending = quoteSend(lines)
  const ok = linesValid(lines) && (job || (who.id && title.trim()))
  const write = (sendIt: boolean) => {
    const id = job?.id ?? createJob({ customerId: who.id!, typeId: w.jobTypes.find((t) => t.category === 'Installs')?.id ?? w.jobTypes[0].id, title: title.trim(), value: 0, urgent: false, note: '', booking: null })
    saveQuote(id, lines, sendIt, note)
    closeLayer()
  }
  const submit = (sendIt: boolean) => {
    setTried(true)
    if (!ok) return
    if (sendIt) void send('quote', sending.done, () => write(true), customer?.email || undefined)
    else act('Draft saved', () => write(false))
  }
  return (
    <Dialog open onClose={closeLayer} size="wide" title={existing ? `Edit ${existing.number}` : 'New quote'} description={customer ? `${customer.name}, ${job!.title.toLowerCase()}` : undefined}
      foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button onClick={() => submit(false)}>{existing?.status === 'sent' || existing?.status === 'review' ? 'Save without sending' : 'Save draft'}</Button><Button variant="primary" busy={busy === 'quote'} onClick={() => submit(true)}>{sending.label}</Button></>}>
      {job ? null : <><CustomerPicker value={who} onChange={setWho} error={tried && !who.id ? 'Choose a customer.' : undefined} /><Field label="What is it for?" error={tried && !title.trim() ? 'Say what the quote is for.' : undefined}>{(p) => <input {...p} value={title} placeholder="New furnace" onChange={(e) => setTitle(e.target.value)} />}</Field></>}
      <LineEditor lines={lines} onChange={setLines} showErrors={tried} />
      {sending.held ? <Field label="Note for the approver" hint={`Quotes over ${money(w.rules.quoteLimit)} need approval before they go out.`}>{(p) => <input {...p} value={note} placeholder="Wants an answer this week" onChange={(e) => setNote(e.target.value)} />}</Field> : null}
    </Dialog>
  )
}

export function InvoiceEditor({ number }: { number: string }) {
  const w = useWorkspace()
  const inv = w.invoices.find((i) => i.number === number)
  const [lines, setLines] = useState<Line[]>(inv?.lines ?? [])
  const [tried, setTried] = useState(false)
  if (!inv) return null
  const save = () => { setTried(true); if (!linesValid(lines)) return; act(`Invoice ${number} saved`, () => saveInvoiceLines(number, lines)); closeLayer() }
  return (
    <Dialog open onClose={closeLayer} size="wide" title={`Edit invoice ${number}`} description={inv.sent ? 'The customer already has this invoice. Send a reminder after changing it.' : undefined} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>Save invoice</Button></>}>
      <LineEditor lines={lines} onChange={setLines} showErrors={tried} />
    </Dialog>
  )
}
