import { useState } from 'react'
import { Copy, Mail } from 'lucide-react'
import { toast } from 'sonner'
import { rewrite, useClaude } from '@/ai/claude'
import { draftMessage, type Tone } from '@/ai/draft'
import { closeLayer, useSend } from '@/app/ui-state'
import { useAccess } from '@/data/access'
import { followUpQuote, remindInvoice } from '@/data/actions'
import { linesTotal } from '@/data/select'
import { useWorkspace } from '@/data/store'
import { money } from '@/lib/format'
import { Button, Dialog, Field, Segmented } from '@/ui/kit'

/** A reminder or follow-up, already written from the record. The person changes what they like and sends it. */
export function MessageDialog({ about, id, text }: { about: 'invoice' | 'quote'; id: string; text?: string }) {
  const w = useWorkspace()
  const { me } = useAccess()
  const connected = useClaude((s) => !!s.key)
  const { busy, send } = useSend()
  const [tone, setTone] = useState<Tone>('friendly')
  const first = draftMessage(w, about, id, 'friendly', me.name)
  const [subject, setSubject] = useState(first?.subject ?? ''), [body, setBody] = useState(text ?? first?.body ?? '')
  const [wish, setWish] = useState(''), [working, setWorking] = useState(false)
  const rec = about === 'invoice' ? w.invoices.find((i) => i.number === id) : w.quotes.find((q) => q.number === id)
  const c = w.customers.find((x) => x.id === w.jobs.find((j) => j.id === rec?.jobId)?.customerId)
  if (!rec || !c || !first) return null
  const amount = money(linesTotal(rec.lines)), dropped = [amount, id].filter((x) => !body.includes(x))
  const pick = (t: Tone) => { setTone(t); const d = draftMessage(w, about, id, t, me.name); if (d) { setSubject(d.subject); setBody(d.body) } }
  const change = async () => { setWorking(true); try { setBody(await rewrite(w, body, wish.trim())); setWish('') } catch (e) { toast.error(e instanceof Error ? e.message : 'That did not work.') } setWorking(false) }
  const words = about === 'invoice' ? { title: `Remind ${c.name}`, go: 'Send reminder', done: 'Reminder sent' } : { title: `Follow up ${c.name}`, go: 'Send follow-up', done: 'Follow-up sent' }
  const finish = () => void send('msg', words.done, () => { if (about === 'invoice') remindInvoice(id, body.trim()); else followUpQuote(id, body.trim()); closeLayer() }, c.name)
  const copy = () => navigator.clipboard.writeText(body).then(() => toast.success('Message copied'), () => toast.error('Your browser blocked copying. Select the text instead.'))
  return (
    <Dialog open onClose={closeLayer} title={words.title} description={c.email ? `To ${c.email}` : 'No email on record'} foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" busy={busy === 'msg'} disabled={!body.trim() || working} onClick={finish}>{words.go}</Button></>}>
      <div className="field"><span className="legend">Tone</span><div><Segmented<Tone> label="Tone" value={tone} onChange={pick} options={[{ id: 'friendly', label: 'Friendly' }, { id: 'plain', label: 'Plain' }, { id: 'firm', label: 'Firm' }]} /></div></div>
      <Field label="Subject">{(p) => <input {...p} value={subject} onChange={(e) => setSubject(e.target.value)} />}</Field>
      <Field label="Message" hint={dropped.length ? `The message no longer mentions ${dropped.join(' or ')}.` : 'Written from the record. It is kept in the job’s history.'}>{(p) => <textarea {...p} rows={11} value={body} onChange={(e) => setBody(e.target.value)} />}</Field>
      <div className="row"><Button small icon={Copy} onClick={() => void copy()}>Copy</Button>{c.email ? <a className="btn btn-s" href={`mailto:${c.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}><Mail size={15} strokeWidth={1.9} />Open in email</a> : null}</div>
      {connected ? <form className="note-form" style={{ marginTop: 0 }} onSubmit={(e) => { e.preventDefault(); void change() }}><input className="input" aria-label="Ask Claude to change it" placeholder="Ask Claude to change it: shorter, mention the plan" value={wish} onChange={(e) => setWish(e.target.value)} /><Button type="submit" busy={working}>Rewrite</Button></form> : null}
    </Dialog>
  )
}
