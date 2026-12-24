import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router'
import { acceptQuote, loseQuote } from '@/data/actions'
import { audited } from '@/data/audit'
import { useWorkspace } from '@/data/store'
import { addDays, shortDate } from '@/lib/dates'
import { firstName } from '@/lib/format'
import { Button, Empty, Field } from '@/ui/kit'
import { Paper } from '@/ui/Paper'

/** What the customer sees: read the quote, sign with a name, or say no. */
export default function QuotePage() {
  const { number = '' } = useParams()
  const w = useWorkspace()
  const quote = w.quotes.find((q) => q.number === number)
  const job = w.jobs.find((j) => j.id === quote?.jobId)
  const customer = w.customers.find((c) => c.id === job?.customerId)
  const [name, setName] = useState('')
  const [tried, setTried] = useState(false)
  useEffect(() => { document.title = quote ? `Quote ${quote.number} from ${w.company.name}` : 'Quote not found' }, [quote, w.company.name])
  if (!quote || !job || !customer) return <main className="pub"><Empty title="This quote is no longer available" action={<Link className="btn" to="/quotes">Back to quotes</Link>}>Call {w.company.phone} and we will send a new one.</Empty></main>
  const open = quote.status === 'sent' || quote.status === 'draft'
  return (
    <main className="pub"><div className="pub-in">
      <Link className="pub-back link" to={`/quotes/${quote.number}`}>Back to Callout</Link>
      <Paper company={w.company.name} number={`Quote ${quote.number}`} name={customer.name} title={job.title} kind={customer.kind} lines={quote.lines}
        meta={<><p className="muted">{w.company.phone}</p><p className="muted">{quote.sent ? `Good until ${shortDate(addDays(quote.sent, 30))}` : 'Preview'}</p></>}>
        {open ? (
          <form style={{ marginTop: 28, display: 'grid', gap: 14 }} onSubmit={(e) => { e.preventDefault(); setTried(true); if (name.trim().length > 1) audited('Quote accepted online', () => acceptQuote(quote.number, name.trim()), { by: name.trim() }) }}>
            <Field label="Type your name to accept" error={tried && name.trim().length < 2 ? 'Type your full name to accept the quote.' : undefined}>{(p) => <input {...p} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />}</Field>
            <div className="row wrap"><Button type="submit" variant="primary">Accept quote</Button><Button onClick={() => audited('Quote declined online', () => loseQuote(quote.number, 'Declined online'), { by: customer.name })}>No thanks</Button></div>
          </form>
        ) : quote.status === 'review' ? <p style={{ marginTop: 26 }} className="muted">Preview. The customer can open this once it is approved.</p> : <p role="status" style={{ marginTop: 26 }} className="strong">{quote.status === 'won' ? `Accepted by ${quote.signedBy ?? customer.name}. We will call to book a day.` : `You said no to this one. Call ${w.company.phone} if you change your mind, ${firstName(customer.name)}.`}</p>}
      </Paper>
    </div></main>
  )
}
