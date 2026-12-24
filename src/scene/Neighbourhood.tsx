import { useMemo, useState } from 'react'
import type { Customer, Job, Technician } from '@/data/types'
import { neighbourhood } from '@/data/config'
import { customerHeat, driveMinutes, jobsOn, lotOf, type Slot } from '@/data/select'
import { useBranch } from '@/data/scope'
import { useWorkspace } from '@/data/store'
import { TODAY } from '@/lib/dates'
import { initials } from '@/lib/format'
import { BuildingShape } from './Building'
import { box, poly, project } from './iso'

const U = 40
const PITCH = 1.55
const ROAD = 0.62
/* The drawing's own frame: x, y, width, height. */
const VB = [-372, -262, 744, 484] as const
const at = (i: number) => (i - 2.5) * PITCH + (Math.floor(i / 2) - 1) * ROAD
const road = (after: number) => (at(after) + at(after + 1)) / 2
const pt = (x: number, y: number) => project(x, y, 0, U)

const BLOCKS = [0, 1, 2].flatMap((by) => [0, 1, 2].map((bx) => {
  const b = box((at(bx * 2) + at(bx * 2 + 1)) / 2, (at(by * 2) + at(by * 2 + 1)) / 2, -0.1, PITCH * 2, PITCH * 2, 0.1)
  return { key: `${bx}${by}`, l: poly(b.left, U), r: poly(b.right, U), t: poly(b.top, U) }
}))

/** Follows the streets between two lots instead of cutting through homes. */
function route(a: [number, number], b: [number, number]) {
  const street = a[1] <= b[1] ? road(Math.min(4, Math.floor(a[1] / 2) * 2 + 1)) : road(Math.max(1, Math.floor(a[1] / 2) * 2 - 1))
  const pts = [[at(a[0]), at(a[1])], [at(a[0]), street], [at(b[0]), street], [at(b[0]), at(b[1])]]
  return `M${pts.map(([x, y]) => pt(x, y).join(' ')).join('L')}`
}

interface Pin { tech: Technician; job: Job; x: number; y: number; stem: number; trail: string | null }

interface Props {
  waiting: { job: Job; slot: Slot | null } | null
  onOpenJob: (id: string) => void
  onOpenCustomer: (id: string) => void
}

export function Neighbourhood({ waiting, onOpenJob, onOpenCustomer }: Props) {
  const w = useWorkspace()
  const branch = useBranch()?.id
  const [hover, setHover] = useState<string | null>(null)

  const homes = useMemo(() => {
    const byName = new Map(w.customers.map((c) => [c.name, c]))
    return neighbourhood
      .flatMap((row, y) => row.map((name, x) => ({ name, x, y })))
      .flatMap(({ name, x, y }) => {
        const customer = name ? byName.get(name) : undefined
        return customer ? [{ customer, x, y, heat: customerHeat(w, customer.id) }] : []
      })
      .sort((a, b) => a.x + a.y - b.x - b.y)
  }, [w])

  const today = useMemo(() => jobsOn(w.jobs, TODAY), [w.jobs])
  const jobFor = (c: Customer) =>
    today.find((j) => j.customerId === c.id && j.stage !== 'paid') ?? w.jobs.find((j) => j.customerId === c.id && !['paid', 'lost'].includes(j.stage))

  const pins = useMemo(() => {
    const home = new Map(homes.map((h) => [h.customer.id, h]))
    return w.technicians.filter((t) => t.active).flatMap((t): Pin[] => {
      const mine = today.filter((j) => j.techId === t.id)
      const on = mine.find((j) => j.stage === 'onsite')
      const travel = mine.find((j) => j.stage === 'scheduled' && j.enRoute)
      const h = home.get((on ?? travel)?.customerId ?? '')
      if (!h) return []
      if (on) {
        const [x, y] = pt(at(h.x), at(h.y))
        return [{ tech: t, job: on, x, y: y - (h.customer.kind === 'tall' ? 92 : 66), stem: 26, trail: null }]
      }
      const rx = road(Math.min(3, Math.floor(h.x / 2) * 2 + 1))
      const [x, y] = pt(rx, at(h.y) - 0.6)
      return [{ tech: t, job: travel!, x, y: y - 12, stem: 0, trail: `M${pt(rx, at(h.y) - 3).join(' ')}L${pt(rx, at(h.y) - 0.6).join(' ')}` }]
    })
  }, [homes, today, w.technicians])

  const path = useMemo(() => {
    if (!waiting?.slot) return null
    const from = today.filter((j) => j.techId === waiting.slot!.tech.id && j.end! <= waiting.slot!.start).sort((a, b) => b.end! - a.end!)[0]
    const a = homes.find((h) => h.customer.id === from?.customerId)
    const b = homes.find((h) => h.customer.id === waiting.job.customerId)
    return a && b ? route([a.x, a.y], [b.x, b.y]) : null
  }, [waiting, today, homes])

  const target = hover ? homes.find((h) => h.customer.id === hover) : undefined
  const tip = target && (() => {
    const [x, y] = pt(at(target.x), at(target.y))
    const job = jobFor(target.customer)
    const from = waiting?.slot ? w.customers.find((c) => c.id === today.find((j) => j.techId === waiting.slot!.tech.id && j.stage === 'onsite')?.customerId) : undefined
    const near = from ?? w.customers.find((c) => lotOf(c.name))
    return { x: ((x - VB[0]) / VB[2]) * 100, y: ((y - (target.customer.kind === 'tall' ? 64 : 42) - VB[1]) / VB[3]) * 100, name: target.customer.name, line: job ? job.title : `${driveMinutes(near, target.customer)} min away` }
  })()

  return (
    <div className="hood">
      <svg viewBox={VB.join(' ')} className="hood-svg" role="group" aria-label="Neighbourhood map">
        {BLOCKS.map((b) => (
          <g key={b.key}><polygon className="slab-l" points={b.l} /><polygon className="slab-r" points={b.r} /><polygon className="slab-t" points={b.t} /></g>
        ))}
        {homes.map((h) => {
          if (h.heat !== 'glow' || (branch && h.customer.branchId !== branch)) return null
          const [x, y] = pt(at(h.x), at(h.y))
          return <ellipse key={h.customer.id} className="halo-pulse" cx={x} cy={y} rx="96" ry="56" fill="url(#heat-halo)" />
        })}
        {pins.map((p) => (p.trail ? <path key={p.tech.id} d={p.trail} className="trail" /> : null))}
        {path ? <path d={path} className="route" /> : null}
        {homes.map((h) => {
          const [x, y] = pt(at(h.x), at(h.y))
          const job = jobFor(h.customer)
          const open = () => (job ? onOpenJob(job.id) : onOpenCustomer(h.customer.id))
          return (
            <g
              key={h.customer.id} className={branch && h.customer.branchId !== branch ? 'home is-other' : 'home'} transform={`translate(${x} ${y})`} role="button"
              tabIndex={h.heat === 'idle' ? -1 : 0} aria-label={`${h.customer.name}${job ? `, ${job.title}` : ''}`}
              onClick={open} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open() } }}
              onPointerEnter={() => setHover(h.customer.id)} onPointerLeave={() => setHover(null)}
              onFocus={() => setHover(h.customer.id)} onBlur={() => setHover(null)}
            >
              <g className="home-lift"><BuildingShape kind={h.customer.kind} heat={h.heat} /></g>
            </g>
          )
        })}
        {pins.map((p) => (
          <g key={p.tech.id} transform={`translate(${p.x} ${p.y})`} className="pin" onClick={() => onOpenJob(p.job.id)}>
            {p.stem ? <line y1="12" y2={12 + p.stem - 8} className="pin-stem" /> : null}
            <g className="pin-in"><circle r="12.5" className={`pin-disc tone-${p.tech.tone}`} /><text className="pin-text" y="3.4">{initials(p.tech.name)}</text></g>
          </g>
        ))}
      </svg>
      {tip ? (
        <div className="hood-tip" style={{ left: `${tip.x}%`, top: `${tip.y}%` }}>
          <span>{tip.name}</span><span className="muted">{tip.line}</span>
        </div>
      ) : null}
    </div>
  )
}
