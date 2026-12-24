import type { ReactNode } from 'react'
import type { BuildingKind, Line } from '@/data/types'
import { linesTotal } from '@/data/select'
import { money } from '@/lib/format'
import { BuildingIcon } from '@/scene/Building'

export function Paper({ company, number, meta, name, title, kind, lines, children }: { company: string; number: string; meta: ReactNode; name: string; title: string; /** Left out for papers that are not about a building, such as parts orders */ kind?: BuildingKind; lines: Line[]; children?: ReactNode }) {
  return (
    <article className="paper" aria-label={number}>
      <div className="paper-top"><div><p className="strong">{company}</p><p className="muted">{number}</p></div><div>{meta}</div></div>
      {kind ? <div className="paper-art"><BuildingIcon kind={kind} heat="paper" size={110} /></div> : <div style={{ height: 34 }} />}
      <h2>{name}</h2><p className="muted">{title}</p>
      <ul className="paper-lines">{lines.map((l) => <li key={l.id}><span>{l.label}{l.detail ? <span className="muted"> &nbsp;{l.detail}</span> : null}</span><span>{money(l.amount)}</span></li>)}</ul>
      <div className="paper-total"><span className="strong">Total</span><span>{money(linesTotal(lines))}</span></div>
      {children}
    </article>
  )
}
