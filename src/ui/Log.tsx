import type { LogEntry } from '@/data/types'
import { shortDate } from '@/lib/dates'

/** What happened, newest first. An entry with a message can be opened to read it. */
export const Log = ({ items, limit }: { items: LogEntry[]; limit?: number }) => (
  <ul className="log">{items.toReversed().slice(0, limit).map((l) => <li key={l.id}>{l.body ? <details><summary>{l.text}</summary><p>{l.body}</p></details> : <span>{l.text}</span>}<span>{shortDate(l.at)}</span></li>)}</ul>
)
