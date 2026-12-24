import { useMemo } from 'react'
import type { Customer, Equipment, EquipmentType } from '@/data/types'
import { isWorn } from '@/data/select'
import { yearsOld } from '@/lib/dates'
import { cx, plural } from '@/lib/format'
import { box, poly, project, ring, type P3 } from './iso'

const U = 74
const p = (pts: P3[]) => poly(pts, U)
const pt = (x: number, y: number, z: number) => project(x, y, z, U)
const line = (a: P3, b: P3) => { const [x1, y1] = pt(...a), [x2, y2] = pt(...b); return { x1, y1, x2, y2 } }

type Slot = 'core' | 'tank' | 'wall' | 'yard' | 'roof' | 'vent'
const SLOT: Record<EquipmentType, Slot> = {
  'Gas furnace': 'core', Boiler: 'core', 'Heat pump': 'yard', 'Air conditioner': 'yard',
  'Water heater': 'tank', Thermostat: 'wall', 'Rooftop unit': 'roof', 'Exhaust fan': 'vent',
}

function Box({ at, size, fan }: { at: P3; size: P3; fan?: number }) {
  const b = box(at[0], at[1], at[2], size[0], size[1], size[2])
  const [x0, x1] = [at[0] - size[0] / 2, at[0] + size[0] / 2]
  const [y0, y1] = [at[1] - size[1] / 2, at[1] + size[1] / 2]
  const vents = [0.25, 0.4, 0.55].map((k) => at[2] + size[2] * k)
  return (
    <>
      <polygon className="q-l" points={p(b.left)} /><polygon className="q-r" points={p(b.right)} /><polygon className="q-t" points={p(b.top)} />
      {vents.map((z) => <line key={z} className="q-line" {...line([x1, y0 + 0.08, z], [x1, y1 - 0.08, z])} />)}
      {fan ? vents.map((z) => <line key={`l${z}`} className="q-line" {...line([x0 + 0.08, y1, z], [x1 - 0.08, y1, z])} />) : null}
      {fan ? <polygon className="q-fan" points={p(ring(at[0], at[1], at[2] + size[2], fan, 28))} /> : null}
      {fan ? [0, 1, 2, 3].map((i) => {
        const a = (i * Math.PI) / 4 + 0.3
        const z = at[2] + size[2]
        return <line key={i} className="q-line" {...line([at[0] + Math.cos(a) * fan, at[1] + Math.sin(a) * fan, z], [at[0] - Math.cos(a) * fan, at[1] - Math.sin(a) * fan, z])} />
      }) : null}
    </>
  )
}
function Tank({ at, r, h }: { at: P3; r: number; h: number }) {
  const [cx0, cy0] = pt(...at)
  const top = cy0 - h * U
  const rx = r * U * 1.225, ry = rx * 0.577
  return (
    <>
      <path className="q-l" d={`M${cx0 - rx} ${top}V${cy0}A${rx} ${ry} 0 0 0 ${cx0 + rx} ${cy0}V${top}Z`} />
      <ellipse className="q-t" cx={cx0} cy={top} rx={rx} ry={ry} />
    </>
  )
}

interface Props { customer: Customer; selected: string | null; onSelect: (id: string | null) => void }

/** The building with its front opened up, so every piece of equipment can be seen and picked. */
export function Cutaway({ customer, selected, onSelect }: Props) {
  const slots = useMemo(() => {
    const m = new Map<Slot, Equipment>()
    for (const e of customer.equipment) if (!m.has(SLOT[e.type])) m.set(SLOT[e.type], e)
    return m
  }, [customer.equipment])

  const home = customer.kind === 'house'
  const X = home ? 1.75 : 1.65, Y = home ? 1.25 : 1.45, H = 1.35, R = 2.25
  const slab = box(0.25, 0, -0.14, 5, 4, 0.14)
  const cls = (s: Slot) => {
    const e = slots.get(s)!
    return cx('q', isWorn(e) && 'q-hot', selected === e.id && 'q-on')
  }
  const hit = (s: Slot) => ({ className: cls(s), onClick: () => onSelect(selected === slots.get(s)!.id ? null : slots.get(s)!.id) })
  const core = slots.get('core')
  const coreHot = core && isWorn(core)
  const glow = pt(0.1, -0.1, 0.4)

  /* Where each label sits, and the point its line reaches. */
  const marks: { slot: Slot; side: 'left' | 'right'; y: number; to: [number, number] }[] = [
    { slot: 'tank', side: 'left', y: -150, to: pt(-1.05, 0.55, 1) },
    { slot: 'vent', side: 'left', y: -190, to: pt(-0.95, 0.65, H + 0.3) },
    { slot: 'core', side: 'left', y: 128, to: pt(0.4, 0.15, 0.35) },
    { slot: 'roof', side: 'right', y: -176, to: pt(0.4, -0.35, H + 0.45) },
    { slot: 'wall', side: 'right', y: home ? -122 : -66, to: pt(1.2, -Y, 0.82) },
    { slot: 'yard', side: 'right', y: 24, to: pt(X + 0.65, 0.35, 0.62) },
  ]
  const VB = { x: -326, y: -215, w: 690, h: 425 }

  return (
    <div className="cut">
      <svg viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} className="cut-svg" aria-hidden="true">
        <polygon className="slab-l" points={p(slab.left)} /><polygon className="slab-r" points={p(slab.right)} /><polygon className="slab-t" points={p(slab.top)} />
        {coreHot ? <ellipse cx={glow[0]} cy={glow[1]} rx="210" ry="125" fill="url(#heat-halo)" /> : null}
        <polygon className="cut-wall" points={p([[-X, -Y, 0], [X, -Y, 0], [X, -Y, H], ...(home ? [] : []), [-X, -Y, H]])} />
        <polygon className="cut-wall" points={p(home ? [[-X, -Y, 0], [-X, Y, 0], [-X, Y, H], [-X, 0, R], [-X, -Y, H]] : [[-X, -Y, 0], [-X, Y, 0], [-X, Y, H], [-X, -Y, H]])} />
        <polygon className="cut-open" points={p([[-X, -0.55, 0.5], [-X, 0.35, 0.5], [-X, 0.35, 1.05], [-X, -0.55, 1.05]])} />
        <polygon className="cut-open" points={p([[X - 0.62, -Y, 0], [X - 0.18, -Y, 0], [X - 0.18, -Y, 0.95], [X - 0.62, -Y, 0.95]].map((q) => [q[0] - 1.2, q[1], q[2]] as P3))} />

        {slots.has('wall') ? <g {...hit('wall')}><polygon className="q-r" points={p([[1.1, -Y, 0.7], [1.3, -Y, 0.7], [1.3, -Y, 0.94], [1.1, -Y, 0.94]])} /><circle className="q-dial" cx={pt(1.2, -Y, 0.82)[0]} cy={pt(1.2, -Y, 0.82)[1]} r="5" /></g> : null}
        {slots.has('tank') ? (
          <g {...hit('tank')}>
            <Tank at={[-1.05, 0.55, 0]} r={0.24} h={0.9} />
            <line className="q-pipe" {...line([-1.12, 0.48, 0.9], [-1.12, 0.48, 1.25])} /><line className="q-pipe hot" {...line([-0.98, 0.62, 0.9], [-0.98, 0.62, 1.2])} />
          </g>
        ) : null}
        {core ? (
          <g {...hit('core')}>
            <Box at={[0.1, -0.1, 0]} size={[0.62, 0.52, 0.92]} />
            {core.type === 'Gas furnace' ? (
              <><Box at={[0.1, -0.1, 0.92]} size={[0.36, 0.3, 0.14]} /><Box at={[0.1, -0.72, 1.06]} size={[2.3, 0.3, 0.2]} /><Box at={[-0.5, 0, 1.06]} size={[0.28, 1.15, 0.18]} /><Box at={[0.35, 0, 1.06]} size={[0.28, 1.15, 0.18]} /></>
            ) : (
              <><line className="q-pipe hot" {...line([0, -0.1, 0.92], [0, -0.1, 1.28])} /><line className="q-pipe" {...line([0.2, -0.1, 0.92], [0.2, -0.1, 1.18])} /><line className="q-pipe hot" {...line([0, -0.1, 1.28], [0, -Y, 1.28])} /></>
            )}
          </g>
        ) : null}

        <g className="cut-frame">
          <polyline points={p([[-X, Y, 0], [X, Y, 0], [X, -Y, 0]])} />
          <polyline points={p([[-X, Y, 0.1], [X, Y, 0.1], [X, -Y, 0.1]])} />
          <line {...line([-X, Y, 0], [-X, Y, H])} /><line {...line([X, Y, 0], [X, Y, H])} /><line {...line([X, -Y, 0], [X, -Y, H])} />
          {home ? (
            <>
              <polygon className="cut-roof" points={p([[-X - 0.15, 0, R], [X + 0.15, 0, R], [X + 0.15, Y + 0.18, H - 0.13], [-X - 0.15, Y + 0.18, H - 0.13]])} />
              <polyline points={p([[X, Y, H], [X, 0, R], [X, -Y, H]])} />
              <polyline points={p([[X + 0.15, 0, R], [X + 0.15, -Y - 0.18, H - 0.13], [-X - 0.15, -Y - 0.18, H - 0.13], [-X - 0.15, 0, R]])} />
              <g className="cut-rafters">{[-1.2, -0.65, -0.1, 0.45, 1, 1.5].map((x) => <polyline key={x} points={p([[x, Y + 0.12, H - 0.1], [x, 0, R], [x, -Y, H]])} />)}</g>
            </>
          ) : (
            <><polygon className="cut-roof" points={p([[-X, -Y, H], [X, -Y, H], [X, Y, H], [-X, Y, H]])} /><polygon points={p([[-X + 0.12, -Y + 0.12, H], [X - 0.12, -Y + 0.12, H], [X - 0.12, Y - 0.12, H], [-X + 0.12, Y - 0.12, H]])} /></>
          )}
        </g>
        {slots.has('roof') ? <g {...hit('roof')}><Box at={[0.4, -0.35, H]} size={[1.15, 0.9, 0.45]} fan={0.3} /></g> : null}
        {slots.has('vent') ? <g {...hit('vent')}><Tank at={[-0.95, 0.65, H]} r={0.2} h={0.28} /></g> : null}
        {slots.has('yard') ? <g {...hit('yard')}><Box at={[X + 0.65, 0.35, 0]} size={[0.74, 0.74, 0.62]} fan={0.29} /></g> : null}

        {marks.map((m) => slots.has(m.slot) ? (
          <g key={m.slot} className="cut-mark">
            <polyline points={`${m.side === 'left' ? -222 : 246},${m.y} ${m.to[0]},${m.y} ${m.to[0]},${m.to[1]}`} />
            <circle cx={m.to[0]} cy={m.to[1]} r="2.6" />
          </g>
        ) : null)}
      </svg>
      {marks.map((m) => {
        const e = slots.get(m.slot)
        if (!e) return null
        const age = yearsOld(e.installed)
        return (
          <button
            key={m.slot} type="button" className={cx('cut-label', `is-${m.side}`, selected === e.id && 'is-on')} aria-pressed={selected === e.id}
            style={{ top: `${((m.y - VB.y) / VB.h) * 100}%` }} onClick={() => onSelect(selected === e.id ? null : e.id)}
          >
            <span>{e.type}</span>
            <span className={isWorn(e) ? 'hot' : 'muted'}>{age} {plural(age, 'year')}</span>
          </button>
        )
      })}
      {customer.equipment.length === 0 ? <p className="cut-empty muted">Add equipment to see it inside the building.</p> : null}
    </div>
  )
}
