import { useState } from 'react'
import { toast } from 'sonner'
import { resetChat, toggleChat } from '@/ai/chat'
import { setKey, testKey, useClaude } from '@/ai/claude'
import { Button, Field, Tag } from '@/ui/kit'

export function AssistantTab() {
  const { key, keep } = useClaude()
  const [text, setText] = useState(''), [stay, setStay] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('')
  const save = async () => {
    const k = text.trim()
    if (!k) { setError('Paste a key first.'); return }
    setBusy(true); setError('')
    const why = await testKey(k)
    setBusy(false)
    if (why) { setError(why); return }
    resetChat(); setKey(k, stay); setText('')
    toast.success('Claude is connected')
  }
  return (
    <>
      <div className="set-row"><div><span className="strong">Built-in answers</span><p>Rules that match your question to your records. They run in this browser and send nothing.</p></div>{key ? <Button small onClick={() => toggleChat(true)}>Open assistant</Button> : <Tag tone="good">In use</Tag>}</div>
      <div className="set-row"><div><span className="strong">Claude</span><p>Understands open questions and writes messages in your words. Needs your own Anthropic key.</p></div>{key ? <Tag tone="good">Connected</Tag> : <Tag>Not connected</Tag>}</div>
      {key ? <div className="set-row"><div><span className="strong">Key ending {key.slice(-4)}</span><p>{keep ? 'Kept on this device until you disconnect.' : 'Kept until you close this tab.'}</p></div><Button variant="danger" onClick={() => { resetChat(); setKey('', false); toast('Claude is disconnected') }}>Disconnect</Button></div> : (
        <form className="form" style={{ paddingTop: 20 }} onSubmit={(e) => { e.preventDefault(); void save() }}>
          <Field label="Anthropic API key" error={error || undefined} hint="Checking the key is free.">{(p) => <input {...p} type="password" autoComplete="off" spellCheck={false} placeholder="sk-ant-" value={text} onChange={(e) => { setText(e.target.value); setError('') }} />}</Field>
          <label className="check"><input type="checkbox" checked={stay} onChange={(e) => setStay(e.target.checked)} />Keep it on this device</label>
          <div className="row"><Button type="submit" variant="primary" busy={busy}>Connect Claude</Button></div>
        </form>
      )}
      <section style={{ paddingTop: 24 }}><h2 style={{ fontSize: 'inherit', marginBottom: 6 }}>Before you connect</h2><ul className="plain">
        <li>What you ask, and the records needed to answer it, go to Anthropic. That includes customer names, phone numbers and notes.</li>
        <li>Anthropic bills your key for each question. If Claude declines a question, Anthropic can pass it to another Claude model.</li>
        <li>The key sits in this browser, so use your own. A team should put a server in between.</li>
        <li>Claude can look things up and suggest changes. It cannot make one without your approval.</li>
      </ul></section>
    </>
  )
}
