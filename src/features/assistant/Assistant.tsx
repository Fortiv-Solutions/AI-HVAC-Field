import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ArrowUp, Check, Pencil, RotateCcw, Square, X } from 'lucide-react'
import { toast } from 'sonner'
import { approveCards, ask, askBuiltIn, editCard, reopenCard, resetChat, skipCard, stopAsking, toggleChat, useChat, type Card, type Message } from '@/ai/chat'
import { useClaude } from '@/ai/claude'
import { STARTERS } from '@/ai/local'
import { look } from '@/ai/proposals'
import type { Proposal } from '@/ai/types'
import { openLayer } from '@/app/ui-state'
import { useScope } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import { cx, money, sum } from '@/lib/format'
import { Button, IconButton } from '@/ui/kit'

/** Turns record numbers and customer names in an answer into links. */
function Linked({ text }: { text: string }) {
  const w = useScope()
  const { find, to } = useMemo(() => {
    const links = new Map<string, string>()
    for (const c of w.customers) links.set(c.name, `/customers/${c.id}`)
    for (const q of w.quotes) links.set(q.number, `/quotes/${q.number}`)
    const names = [...links.keys()].sort((a, b) => b.length - a.length).map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    const invoices = new Set(w.invoices.map((i) => i.number))
    return { find: new RegExp(`(${names.join('|')}|[Ii]nvoice \\d{4})`, 'g'), to: (s: string) => links.get(s) ?? (/^invoice/i.test(s) && invoices.has(s.slice(-4)) ? `/invoices/${s.slice(-4)}` : null) }
  }, [w.customers, w.quotes, w.invoices])
  const inline = (s: string) => s.split(find).map((p, i) => { const href = i % 2 ? to(p) : null; return href ? <Link key={i} className="link" to={href}>{p}</Link> : p })
  const lines = text.split('\n').filter((l) => l.trim()), out: React.ReactNode[] = []
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('- ')) { out.push(<p key={i}>{inline(lines[i])}</p>); continue }
    const list = []
    while (lines[i]?.startsWith('- ')) list.push(<li key={i}>{inline(lines[i++].slice(2))}</li>)
    out.push(<ul key={`l${i--}`}>{list}</ul>)
  }
  return <>{out}</>
}

/** Opens the form that can change a suggestion before it goes ahead. */
function edit(p: Proposal) {
  switch (p.kind) {
    case 'remind': openLayer({ type: 'message', about: 'invoice', id: p.number, text: p.message }); break
    case 'followUp': openLayer({ type: 'message', about: 'quote', id: p.number, text: p.message }); break
    case 'assign': openLayer({ type: 'book', jobId: p.jobId }); break
    case 'visit': openLayer({ type: 'visit', customerId: p.customerId }); break
    case 'sendInvoice': openLayer({ type: 'invoice', number: p.number }); break
    case 'job': openLayer({ type: 'newJob', draft: p.draft }); break
    case 'order': openLayer({ type: 'order', supplier: p.supplier, lines: p.lines }); break
  }
}
const EDITS: Partial<Record<Proposal['kind'], string>> = { remind: 'Edit message', followUp: 'Edit message', assign: 'Other time', visit: 'Other time', sendInvoice: 'Edit', job: 'Edit', order: 'Edit' }
const MANY: Partial<Record<Proposal['kind'], (n: number) => string>> = { remind: (n) => `Send ${n} reminders`, followUp: (n) => `Send ${n} follow-ups`, sendInvoice: (n) => `Send ${n} invoices`, visit: (n) => `Book ${n} visits` }

function Cards({ cards }: { cards: Card[] }) {
  const w = useWorkspace()
  const [off, setOff] = useState<ReadonlySet<string>>(new Set())
  const all = cards.map((c) => ({ c, v: look(w, c.p) })), open = all.filter((x) => x.c.state === 'open' && !x.v.closed), chosen = open.filter((x) => !off.has(x.c.id))
  const many = cards.length > 1, one = open[0]
  const run = (list: Card[]) => { const why = approveCards(list); if (why) toast.error(why) }
  const flip = (id: string) => setOff((s) => { const n = new Set(s); if (!n.delete(id)) n.add(id); return n })
  const kinds = new Set(chosen.map((x) => x.c.p.kind)), total = sum(chosen, (x) => x.v.amount ?? 0)
  return (
    <div className="steps-box" role="group" aria-label={many ? 'Suggested steps' : 'Suggested step'}>
      <ul>{all.map(({ c, v }) => { const live = c.state === 'open' && !v.closed; return (
        <li key={c.id} className={cx('step', !live && 'is-closed')}>
          {many ? live ? <label className="check"><input type="checkbox" checked={!off.has(c.id)} onChange={() => flip(c.id)} aria-label={v.title} /></label> : <span className="step-mark">{c.state === 'done' ? <Check size={15} strokeWidth={2} /> : null}</span> : null}
          <span className="grow"><span className="strong">{v.to ? <Link to={v.to}>{v.title}</Link> : v.title}</span><small>{live ? v.detail : c.state === 'done' ? v.done : c.state === 'skipped' ? 'Skipped' : c.state === 'edited' ? 'Opened in a form' : v.closed}{live && v.warn ? <span className="hot"> {v.warn}.</span> : null}</small></span>
          {v.amount ? <span className="strong num">{money(v.amount)}</span> : null}
          {many && live && EDITS[c.p.kind] ? <IconButton icon={Pencil} label={`${EDITS[c.p.kind]}: ${v.title}`} small variant="ghost" tip={false} onClick={() => { edit(c.p); editCard(c) }} /> : null}
          {(c.state === 'skipped' || c.state === 'edited') && !v.closed ? <Button small variant="ghost" onClick={() => reopenCard(c)}>Bring back</Button> : null}
        </li>) })}</ul>
      {open.length ? <div className="steps-foot">
        {open.length === 1 ? <Button small variant="primary" disabled={!chosen.length} onClick={() => run([one.c])}>{one.v.action}</Button> : <Button small variant="primary" disabled={!chosen.length} onClick={() => run(chosen.map((x) => x.c))}>{chosen.length === 1 ? chosen[0].v.action : (kinds.size === 1 && MANY[chosen[0]?.c.p.kind]?.(chosen.length)) || `Approve ${chosen.length}`}</Button>}
        {!many && EDITS[one.c.p.kind] ? <Button small onClick={() => { edit(one.c.p); editCard(one.c) }}>{EDITS[one.c.p.kind]}</Button> : null}
        <Button small variant="ghost" onClick={() => open.forEach((x) => skipCard(x.c))}>{open.length > 1 ? 'Skip all' : 'Skip'}</Button>
        {many && kinds.size === 1 && chosen.length > 1 && total ? <span className="muted num grow">{money(total)}</span> : null}
      </div> : null}
    </div>
  )
}

function Answer({ m, last }: { m: Message; last: boolean }) {
  const busy = useChat((s) => s.busy)
  const working = last && busy !== null
  return (
    <div className="msg" aria-busy={working || undefined}>
      {m.text ? <Linked text={m.text} /> : null}
      {working ? <p className="muted msg-busy"><span className="spin" />{busy}</p> : null}
      {m.stopped ? <p className="muted">Stopped.</p> : null}
      {m.error ? <div role="alert"><p className="bad">{m.error}</p>{m.asked ? <div className="chips"><Button small onClick={() => askBuiltIn(m.asked!)}>Use built-in answers</Button><Button small variant="ghost" onClick={() => void ask(m.asked!)}>Try again</Button></div> : null}</div> : null}
      {m.rows?.length ? <ul className="found">{m.rows.map((r, i) => <li key={i}><Link to={r.to}><span className="grow"><span className="strong truncate">{r.title}</span>{r.note ? <small className={r.hot ? 'hot' : undefined}>{r.note}</small> : null}</span>{r.value ? <span className="strong num">{r.value}</span> : null}</Link></li>)}</ul> : null}
      {m.cards?.length ? <Cards cards={m.cards} /> : null}
      {last && m.ask?.length ? <div className="chips">{m.ask.map((q) => <Button key={q} small onClick={() => void ask(q)}>{q}</Button>)}</div> : null}
    </div>
  )
}

/** Beside the page on a wide screen, over it on a small one. Only a person's click ever changes a record. */
export function Assistant() {
  const { messages, busy } = useChat()
  const connected = useClaude((s) => !!s.key)
  const navigate = useNavigate()
  const [text, setText] = useState('')
  const input = useRef<HTMLTextAreaElement>(null), log = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const before = document.activeElement
    input.current?.focus({ preventScroll: true })
    return () => { if (before instanceof HTMLElement && before.isConnected) before.focus({ preventScroll: true }) }
  }, [])
  /* The question goes to the top, so an answer is always read from its start. */
  useEffect(() => { const l = log.current, mine = l?.querySelectorAll<HTMLElement>('.msg-you, .msg'); const at = messages.at(-1)?.from === 'you' ? mine?.[mine.length - 1] : [...(mine ?? [])].findLast((e) => e.classList.contains('msg-you')) ?? mine?.[mine.length - 1]; if (l && at) l.scrollTop = at.offsetTop - 16 }, [messages.length])
  const send = () => { if (!text.trim() || busy) return; void ask(text); setText('') }
  return (
    <aside className="ask" aria-label="Assistant" onKeyDown={(e) => { if (e.key === 'Escape' && !e.defaultPrevented) toggleChat(false) }}>
      <div className="ask-head"><h2 className="grow">Assistant</h2>{messages.length ? <IconButton icon={RotateCcw} label="New conversation" small variant="ghost" onClick={() => { resetChat(); input.current?.focus() }} /> : null}<IconButton icon={X} label="Close assistant" small variant="ghost" tip={false} onClick={() => toggleChat(false)} /></div>
      <div className="ask-log" role="log" aria-label="Conversation" tabIndex={0} ref={log} onClick={(e) => { if (e.target instanceof Element && e.target.closest('a') && matchMedia('(max-width: 1359px)').matches) toggleChat(false) }}>
        {messages.length === 0 ? <div className="ask-start"><p className="strong">Ask about your work, or say what you need done.</p><p className="muted">Paste a customer’s message to turn it into a job. Nothing changes until you approve it.</p><div className="ask-ideas">{STARTERS.map((q) => <button key={q} type="button" onClick={() => void ask(q)}>{q}</button>)}</div></div> : null}
        {messages.map((m, i) => (m.from === 'you' ? <p key={m.id} className="msg-you">{m.text}</p> : <Answer key={m.id} m={m} last={i === messages.length - 1} />))}
      </div>
      <form className="ask-form" onSubmit={(e) => { e.preventDefault(); send() }}>
        <div className="ask-box">
          <textarea ref={input} rows={1} value={text} aria-label="Ask the assistant" placeholder="Ask, or paste a message" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
          {busy ? <IconButton icon={Square} label="Stop" small tip={false} onClick={stopAsking} /> : <IconButton icon={ArrowUp} type="submit" label="Send" small variant="primary" tip={false} disabled={!text.trim()} />}
        </div>
        <p className="ask-note">{connected ? 'Answers by Claude. The records it reads go to Anthropic.' : 'Built-in answers, worked out in this browser.'} <button type="button" className="link" onClick={() => navigate('/settings/assistant')}>{connected ? 'Change' : 'Connect Claude'}</button></p>
      </form>
    </aside>
  )
}
