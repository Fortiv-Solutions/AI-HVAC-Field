import { create } from 'zustand'
import { can, currentPerson } from '@/data/access'
import { inBranch } from '@/data/scope'
import { getWorkspace, usePrefs } from '@/data/store'
import { uid } from '@/lib/format'
import { converse, newThread, useClaude, type Thread } from './claude'
import { answer } from './local'
import { approve, look } from './proposals'
import type { Ctx, Proposal, Row } from './types'

export interface Card { id: string; p: Proposal; state: 'open' | 'done' | 'skipped' | 'edited' }
export interface Message { id: string; from: 'you' | 'assistant'; text: string; rows?: Row[]; cards?: Card[]; ask?: string[]; /** Written by Claude, not the built-in rules */ claude?: boolean; error?: string; asked?: string; stopped?: boolean }
interface Chat { open: boolean; messages: Message[]; busy: string | null; about?: string }

export const useChat = create<Chat>(() => ({ open: false, messages: [], busy: null }))
export const toggleChat = (open?: boolean) => useChat.setState((s) => ({ open: open ?? !s.open }))

let thread: Thread | null = null, stopper: AbortController | null = null
/** What the person did with the cards since Claude last spoke. */
let news: string[] = []

export const context = (): Ctx => { const full = getWorkspace(); return { full, w: inBranch(full, usePrefs.getState().branch), can, about: useChat.getState().about } }
export function resetChat() { stopper?.abort(); stopper = null; thread = null; news = []; useChat.setState({ messages: [], busy: null, about: undefined }) }
/* Another person or branch means other records, so their conversation starts clean. */
usePrefs.subscribe((now, was) => { if (now.userId !== was.userId || now.branch !== was.branch) resetChat() })

const cards = (list?: Proposal[]) => list?.map((p): Card => ({ id: uid('card'), p, state: 'open' }))
const put = (m: Message) => useChat.setState((s) => ({ messages: [...s.messages, m] }))
const patch = (id: string, p: Partial<Message>) => useChat.setState((s) => ({ messages: s.messages.map((m) => (m.id === id ? { ...m, ...p } : m)) }))

const DOING: Record<string, string> = { get_plan_for_today: 'Looking at today', find_customer: 'Finding the customer', get_customer: 'Reading the customer', list_invoices: 'Reading invoices', list_open_quotes: 'Reading quotes', get_schedule: 'Reading the schedule', find_open_times: 'Looking for a gap', list_parts: 'Checking stock', get_report: 'Adding up the report', get_forecast: 'Working out the forecast' }

export function askBuiltIn(text: string) {
  const r = answer(text, context())
  put({ id: uid('m'), from: 'assistant', text: r.text, rows: r.rows, cards: cards(r.proposals), ask: r.ask })
  if (r.about) useChat.setState({ about: r.about })
}
export async function ask(text: string) {
  const q = text.trim()
  if (!q || useChat.getState().busy) return
  useChat.setState({ open: true })
  put({ id: uid('m'), from: 'you', text: q })
  if (!useClaude.getState().key) { askBuiltIn(q); return }
  const id = uid('m'), stop = new AbortController(), full = getWorkspace(), me = currentPerson(), branch = usePrefs.getState().branch
  stopper = stop
  thread ??= newThread(full, { name: me.name, role: full.roles.find((r) => r.id === me.roleId)?.name ?? '' }, full.branches.find((b) => b.id === branch)?.name ?? 'all branches')
  const mine = thread, told = news
  news = []
  put({ id, from: 'assistant', text: '', claude: true })
  useChat.setState({ busy: 'Thinking' })
  try {
    const r = await converse(mine, told.length ? `[Since your last message: ${told.join('; ')}]\n\n${q}` : q, context, { text: (t) => patch(id, { text: t }), busy: (t) => useChat.setState({ busy: DOING[t] ?? 'Preparing a suggestion' }) }, stop.signal)
    if (stopper !== stop) return
    patch(id, { text: r.text, cards: cards(r.proposals), stopped: stop.signal.aborted })
    if (stop.signal.aborted) news = told
  } catch (e) {
    if (stopper !== stop) return
    news = told
    patch(id, { error: e instanceof Error ? e.message : 'Something went wrong.', asked: q })
  }
  useChat.setState({ busy: null })
}
/** For buttons elsewhere that ask a fixed question. The built-in rules know these, so they never cost anything. */
export function quick(q: string) {
  if (useChat.getState().busy) return
  useChat.setState({ open: true })
  put({ id: uid('m'), from: 'you', text: q })
  askBuiltIn(q)
  news.push(`the app itself answered "${q}"`)
}
export const stopAsking = () => stopper?.abort()
/** Shows prepared steps without asking a question, for buttons elsewhere in the app. */
export function show(text: string, proposals: Proposal[], ask?: string[]) {
  if (useChat.getState().busy) return
  useChat.setState({ open: true })
  put({ id: uid('m'), from: 'assistant', text, cards: cards(proposals), ask })
}

const setCards = (ids: string[], state: Card['state']) => useChat.setState((s) => ({ messages: s.messages.map((m) => (m.cards?.some((c) => ids.includes(c.id)) ? { ...m, cards: m.cards.map((c) => (ids.includes(c.id) ? { ...c, state } : c)) } : m)) }))
/** Approves one card or several as a single step. Returns why nothing happened, if nothing did. */
export function approveCards(list: Card[]): string | null {
  const ready = list.filter((c) => c.state === 'open' && !look(getWorkspace(), c.p).closed), ids = ready.map((c) => c.id), titles = ready.map((c) => look(getWorkspace(), c.p).title)
  const why = approve(ready.map((c) => c.p), () => { setCards(ids, 'open'); news.push(...titles.map((t) => `undid "${t}"`)) })
  if (why) return why
  setCards(ids, 'done')
  news.push(...titles.map((t) => `approved "${t}"`))
  return null
}
export const skipCard = (c: Card) => { setCards([c.id], 'skipped'); news.push(`skipped "${look(getWorkspace(), c.p).title}"`) }
/** These open a form that saves its own change, so approving the card as well would do it twice. */
export const editCard = (c: Card) => { if (['assign', 'job', 'order'].includes(c.p.kind)) setCards([c.id], 'edited') }
export const reopenCard = (c: Card) => setCards([c.id], 'open')
