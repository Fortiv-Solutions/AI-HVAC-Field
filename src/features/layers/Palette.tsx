import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { Dialog as RDialog } from 'radix-ui'
import { Command } from 'cmdk'
import { ArrowRight, FileText, MessageSquareText, Plus, Package, Receipt, UserPlus, UserRound, Wrench } from 'lucide-react'
import { ask, toggleChat } from '@/ai/chat'
import { closeLayer, openLayer } from '@/app/ui-state'
import { useNav } from '@/app/nav'
import { SETTINGS } from '@/app/Sidebar'
import { can } from '@/data/access'
import { customerMap, linesTotal, pipelineJobs, stageLabel } from '@/data/select'
import { usePrefs, useWorkspace } from '@/data/store'
import { onHand } from '@/data/stock'
import { money } from '@/lib/format'

export function Palette() {
  const w = useWorkspace()
  const navigate = useNavigate()
  const [q, setQ] = useState('')
  const s = q.trim().toLowerCase()
  const has = (...v: string[]) => v.some((x) => x.toLowerCase().includes(s))
  const found = useMemo(() => {
    if (!s) return { customers: [], jobs: [], quotes: [], invoices: [], parts: [] }
    const by = customerMap(w.customers)
    const jobs = new Map(w.jobs.map((j) => [j.id, j]))
    const nameOf = (jobId: string) => by.get(jobs.get(jobId)?.customerId ?? '')?.name ?? ''
    const hit = (...v: string[]) => v.some((x) => x.toLowerCase().includes(s))
    return {
      parts: w.parts.filter((p) => hit(p.name, p.sku)).slice(0, 4),
      customers: w.customers.filter((c) => hit(c.name, c.address, c.phone)).slice(0, 6),
      jobs: pipelineJobs(w.jobs).map((j) => ({ j, name: by.get(j.customerId)?.name ?? '' })).filter((x) => hit(x.name, x.j.title)).slice(0, 5),
      quotes: w.quotes.map((x) => ({ x, name: nameOf(x.jobId) })).filter((r) => hit(r.x.number, r.name)).slice(0, 4),
      invoices: w.invoices.map((x) => ({ x, name: nameOf(x.jobId) })).filter((r) => hit(r.x.number, r.name)).reverse().slice(0, 4),
    }
  }, [s, w])
  const go = (to: string) => { closeLayer(); navigate(to) }
  /* Search covers every branch, so opening a hidden record switches back to all of them. */
  const open = (to: string, customerId?: string) => {
    const { branch } = usePrefs.getState()
    if (branch !== 'all' && w.customers.find((c) => c.id === customerId)?.branchId !== branch) usePrefs.setState({ branch: 'all' })
    go(to)
  }
  const owner = (jobId: string) => w.jobs.find((j) => j.id === jobId)?.customerId
  const pages = [...useNav().flatMap((g) => g.items), SETTINGS].filter((p) => has(p.label))
  const actions = [
    { label: 'New job', icon: Plus, run: () => openLayer({ type: 'newJob' }) },
    { label: 'New quote', icon: FileText, run: () => openLayer({ type: 'quote' }) },
    { label: 'New customer', icon: UserPlus, run: () => openLayer({ type: 'customer' }) },
    ...(can('stock') ? [{ label: 'New order', icon: Package, run: () => openLayer({ type: 'order' }) }] : []),
  ].filter((a) => has(a.label))
  const nothing = s && !actions.length && !pages.length && Object.values(found).every((l) => !l.length)
  return (
    <RDialog.Root open onOpenChange={(o) => { if (!o) closeLayer() }}>
      <RDialog.Portal>
        <RDialog.Overlay className="scrim" />
        <RDialog.Content className="dialog palette" aria-describedby={undefined} style={{ marginTop: '12vh' }}>
          <RDialog.Title className="sr">Search everything</RDialog.Title>
          <Command shouldFilter={false} label="Search everything">
            <Command.Input autoFocus placeholder="Search customers, jobs, quotes and invoices" value={q} onValueChange={setQ} />
            <Command.List className="palette-list">
              {nothing ? <div className="empty" style={{ padding: 32 }}><strong>Nothing matches “{q}”</strong>Try a name, a street or a number.</div> : null}
              {found.customers.length ? <Command.Group heading="Customers">{found.customers.map((c) => <Command.Item key={c.id} value={c.id} onSelect={() => open(`/customers/${c.id}`, c.id)}><UserRound size={16} /><span>{c.name}</span><span className="muted truncate">{c.address}</span></Command.Item>)}</Command.Group> : null}
              {found.jobs.length ? <Command.Group heading="Open jobs">{found.jobs.map(({ j, name }) => <Command.Item key={j.id} value={j.id} onSelect={() => open(`/pipeline?job=${j.id}`, j.customerId)}><Wrench size={16} /><span>{name}</span><span className="muted truncate">{j.title}, {stageLabel(j.stage).toLowerCase()}</span></Command.Item>)}</Command.Group> : null}
              {found.quotes.length ? <Command.Group heading="Quotes">{found.quotes.map(({ x, name }) => <Command.Item key={x.number} value={x.number} onSelect={() => open(`/quotes/${x.number}`, owner(x.jobId))}><FileText size={16} /><span>{x.number}</span><span className="muted truncate">{name}, {money(linesTotal(x.lines))}</span></Command.Item>)}</Command.Group> : null}
              {found.invoices.length ? <Command.Group heading="Invoices">{found.invoices.map(({ x, name }) => <Command.Item key={x.number} value={`i${x.number}`} onSelect={() => open(`/invoices/${x.number}`, owner(x.jobId))}><Receipt size={16} /><span>{x.number}</span><span className="muted truncate">{name}, {money(linesTotal(x.lines))}</span></Command.Item>)}</Command.Group> : null}
              {found.parts.length ? <Command.Group heading="Parts">{found.parts.map((p) => <Command.Item key={p.id} value={`p${p.id}`} onSelect={() => { go('/stock'); if (can('stock')) openLayer({ type: 'part', id: p.id }) }}><Package size={16} /><span>{p.name}</span><span className="muted truncate">{p.sku}, {onHand(p)} on hand</span></Command.Item>)}</Command.Group> : null}
              {actions.length ? <Command.Group heading="Do">{actions.map((a) => <Command.Item key={a.label} value={a.label} onSelect={a.run}><a.icon size={16} />{a.label}</Command.Item>)}</Command.Group> : null}
              {pages.length ? <Command.Group heading="Go to">{pages.map((p) => <Command.Item key={p.to} value={p.to} onSelect={() => go(p.to)}><ArrowRight size={16} />{p.label}</Command.Item>)}</Command.Group> : null}
              <Command.Group heading="Ask"><Command.Item value="ask" onSelect={() => { closeLayer(); if (s) void ask(q); else toggleChat(true) }}><MessageSquareText size={16} /><span className="truncate">{s ? `Ask the assistant: “${q.trim()}”` : 'Ask the assistant'}</span></Command.Item></Command.Group>
            </Command.List>
          </Command>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  )
}
