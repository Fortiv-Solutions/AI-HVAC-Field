import { memo } from 'react'
import type { BuildingKind } from '@/data/types'
import type { Heat } from '@/data/select'
import { BuildingShape } from './Building'
import { box, poly, project } from './iso'

const slab = box(0, 0, -0.1, 4.5, 4.5, 0.1)
/* Fill from the middle outwards so a short stage still looks composed. */
const SPOTS: [number, number][] = [[0, 0], [-1, 0], [0, -1], [1, 0], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]

export const Plate = memo(function Plate({ items }: { items: { id: string; kind: BuildingKind; heat: Heat }[] }) {
  const placed = items.slice(0, 9).map((b, i) => ({ ...b, spot: SPOTS[i] })).sort((a, b) => a.spot[0] + a.spot[1] - b.spot[0] - b.spot[1])
  return (
    <svg className="plate" viewBox="-160 -112 320 212" aria-hidden="true">
      <polygon className="slab-l" points={poly(slab.left, 40)} />
      <polygon className="slab-r" points={poly(slab.right, 40)} />
      <polygon className="slab-t" points={poly(slab.top, 40)} />
      {placed.some((b) => b.heat === 'glow') ? <ellipse cx="0" cy="0" rx="150" ry="88" fill="url(#heat-halo)" /> : null}
      {placed.map((b) => {
        const [x, y] = project(b.spot[0] * 1.42, b.spot[1] * 1.42, 0, 40)
        return <g key={b.id} transform={`translate(${x} ${y})`}><BuildingShape kind={b.kind} heat={b.heat} /></g>
      })}
    </svg>
  )
})
