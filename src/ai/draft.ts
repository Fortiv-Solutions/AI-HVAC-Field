import type { Workspace } from '@/data/types'
import { customerMap, daysLate, jobMap, linesTotal } from '@/data/select'
import { TODAY, addDays, daysBetween, shortDate } from '@/lib/dates'
import { firstName, money, plural } from '@/lib/format'

export type Tone = 'friendly' | 'plain' | 'firm'
export interface Draft { subject: string; body: string }

/** Businesses are greeted by their whole name, people by their first. */
const greet = (name: string, kind: string) => (kind === 'house' ? firstName(name) : name)

/** Writes the message from the record, so amounts and dates are always the real ones. */
export function draftMessage(w: Workspace, about: 'invoice' | 'quote', id: string, tone: Tone, from: string): Draft | null {
  const rec = about === 'invoice' ? w.invoices.find((i) => i.number === id) : w.quotes.find((q) => q.number === id)
  const job = rec && jobMap(w.jobs).get(rec.jobId), c = job && customerMap(w.customers).get(job.customerId)
  if (!rec || !job || !c) return null
  const amount = money(linesTotal(rec.lines)), work = job.title.toLowerCase(), hi = greet(c.name, c.kind)
  const sign = `${from}\n${w.company.name}\n${w.company.phone}`
  if (about === 'invoice') {
    const inv = w.invoices.find((i) => i.number === id)!, late = daysLate(inv), due = inv.due ? shortDate(inv.due) : 'soon'
    const state = late ? `was due on ${due}, ${late} ${plural(late, 'day')} ago` : `is due on ${due}`
    return {
      subject: late ? `Invoice ${id} is ${late} ${plural(late, 'day')} late` : `Invoice ${id} is due ${due}`,
      body: {
        friendly: `Hi ${hi},\n\nThank you for having us out for the ${work}. Invoice ${id} for ${amount} ${state}. If it is already on its way, please ignore this.\n\nIf anything on it looks wrong, just reply and we will sort it out.\n\n${sign}`,
        plain: `Hello ${hi},\n\nInvoice ${id} for ${amount} (${work}) ${state}. Please let us know when to expect payment.\n\n${sign}`,
        firm: `Hello ${hi},\n\nInvoice ${id} for ${amount} (${work}) ${state} and we have not received it. Please pay it by ${shortDate(addDays(TODAY, 7))}, or call us today if something is stopping you.\n\n${sign}`,
      }[tone],
    }
  }
  const quote = w.quotes.find((q) => q.number === id)!, sent = quote.sent ?? TODAY, until = shortDate(addDays(sent, 30)), age = daysBetween(sent, TODAY)
  const when = age ? `on ${shortDate(sent)}` : 'today', open = daysBetween(TODAY, addDays(sent, 30)) >= 0
  return {
    subject: `Your quote for ${work}`,
    body: {
      friendly: `Hi ${hi},\n\nWe sent you quote ${id} for the ${work} ${when}. It comes to ${amount}. Is there anything you would like us to explain or change?\n\n${open ? `The price holds until ${until}. Reply with a yes and we will find you a day.` : 'Reply and we will refresh the price for you.'}\n\n${sign}`,
      plain: `Hello ${hi},\n\nQuote ${id} for the ${work} is ${amount}. ${open ? `The price holds until ${until}.` : 'We can refresh the price if you are still interested.'} Would you like to go ahead?\n\n${sign}`,
      firm: `Hello ${hi},\n\nWe are planning the next two weeks and would like to know whether to keep a place for your ${work}. Quote ${id} is ${amount}${open ? ` and runs out on ${until}` : ''}. Please reply with a yes or a no.\n\n${sign}`,
    }[tone],
  }
}
