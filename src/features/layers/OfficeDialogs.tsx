import { useState } from 'react'
import { act, closeLayer } from '@/app/ui-state'
import { useNav } from '@/app/nav'
import { returnOrder, returnQuote } from '@/data/actions'
import { usePrefs } from '@/data/store'
import { Button, Dialog, Field } from '@/ui/kit'

export function SendBackDialog({ kind, id }: { kind: 'quote' | 'order'; id: string }) {
  const [reason, setReason] = useState('')
  const [tried, setTried] = useState(false)
  const save = () => {
    setTried(true)
    if (!reason.trim()) return
    act(`${id} sent back`, () => (kind === 'quote' ? returnQuote : returnOrder)(id, reason.trim()))
    closeLayer()
  }
  return (
    <Dialog open onClose={closeLayer} size="slim" title={`Send ${id} back`} description="It becomes a draft again, with your reason on it." foot={<><Button variant="ghost" onClick={closeLayer}>Cancel</Button><Button variant="primary" onClick={save}>Send back</Button></>}>
      <Field label="What should change?" error={tried && !reason.trim() ? 'Say what should change.' : undefined}>{(p) => <textarea {...p} autoFocus value={reason} placeholder="Add the disposal fee" onChange={(e) => setReason(e.target.value)} />}</Field>
    </Dialog>
  )
}

const Keys = ({ k }: { k: string[] }) => <span className="row" style={{ gap: 4 }}>{k.map((x) => <kbd className="kbd" key={x}>{x}</kbd>)}</span>
export function ShortcutsDialog() {
  const pages = useNav().flatMap((g) => g.items)
  const on = usePrefs((s) => s.shortcuts)
  return (
    <Dialog open onClose={closeLayer} title="Keyboard shortcuts" description={on ? 'Turn single keys off in Settings, Appearance.' : 'Single keys are off. Turn them on in Settings, Appearance.'}>
      <div className="keys">
        <section><h3>Do</h3>{([['Search everything', ['Ctrl', 'K']], ['Ask the assistant', ['Ctrl', 'J']], ['New job', ['N']], ['Collapse the sidebar', ['[']], ['Show this list', ['?']]] as [string, string[]][]).map(([l, k]) => <div key={l}><span>{l}</span><Keys k={k} /></div>)}</section>
        <section><h3>Go to</h3>{pages.map((p) => <div key={p.to}><span>{p.label}</span><Keys k={['G', p.key!.toUpperCase()]} /></div>)}</section>
      </div>
    </Dialog>
  )
}
