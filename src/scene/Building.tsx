import { memo } from 'react'
import type { BuildingKind } from '@/data/types'
import type { Heat } from '@/data/select'
import { box, poly, ring, type P3 } from './iso'

const U = 40
interface Face { c: string; d: string }

function windows(out: Face[], wall: 'left' | 'right', at: number, from: number, to: number, n: number, z: number, h: number) {
  const step = (to - from) / n
  const w = step * 0.42
  for (let i = 0; i < n; i++) {
    const a = from + step * (i + 0.5) - w / 2
    const pts: P3[] = wall === 'left'
      ? [[a, at, z], [a + w, at, z], [a + w, at, z + h], [a, at, z + h]]
      : [[at, a, z], [at, a + w, z], [at, a + w, z + h], [at, a, z + h]]
    out.push({ c: 'win', d: poly(pts, U) })
  }
}
function unit(out: Face[], x: number, y: number, z: number, s: number, h: number) {
  const b = box(x, y, z, s, s, h)
  out.push({ c: 'ul', d: poly(b.left, U) }, { c: 'ur', d: poly(b.right, U) }, { c: 'ut', d: poly(b.top, U) }, { c: 'fan', d: poly(ring(x, y, z + h, s * 0.33, 14), U) })
}

function build(kind: BuildingKind): Face[] {
  const f: Face[] = []
  if (kind === 'house') {
    const X = 0.52, Y = 0.4, H = 0.42, R = 0.8, o = 0.06
    f.push({ c: 'rb', d: poly([[-X - o, 0, R], [X + o, 0, R], [X + o, -Y - o, H - 0.04], [-X - o, -Y - o, H - 0.04]], U) })
    f.push({ c: 'wl', d: poly([[-X, Y, 0], [X, Y, 0], [X, Y, H], [-X, Y, H]], U) })
    f.push({ c: 'wr', d: poly([[X, Y, 0], [X, -Y, 0], [X, -Y, H], [X, 0, R - 0.02], [X, Y, H]], U) })
    windows(f, 'left', Y, -X + 0.04, X - 0.04, 3, 0.13, 0.17)
    windows(f, 'right', X, -Y + 0.02, Y - 0.02, 2, 0.13, 0.17)
    f.push({ c: 'ra', d: poly([[-X - o, 0, R], [X + o, 0, R], [X + o, Y + o, H - 0.05], [-X - o, Y + o, H - 0.05]], U) })
    unit(f, X + 0.24, 0.12, 0, 0.28, 0.2)
    return f
  }
  const S = kind === 'shop' ? 0.52 : 0.46
  const H = kind === 'shop' ? 0.42 : 1.05
  const b = box(0, 0, 0, S * 2, S * 2, H)
  f.push({ c: 'wl', d: poly(b.left, U) }, { c: 'wr', d: poly(b.right, U) })
  const rows = kind === 'shop' ? 1 : 3
  const cols = kind === 'shop' ? 4 : 3
  for (let i = 0; i < rows; i++) {
    const z = 0.13 + i * 0.31
    windows(f, 'left', S, -S + 0.05, S - 0.05, cols, z, 0.17)
    windows(f, 'right', S, -S + 0.05, S - 0.05, cols, z, 0.17)
  }
  f.push({ c: 'ra', d: poly(b.top, U) })
  const i = S - 0.07
  f.push({ c: 'rim', d: poly([[-i, -i, H], [i, -i, H], [i, i, H], [-i, i, H]], U) })
  unit(f, -0.16, -0.16, H, 0.32, 0.14)
  unit(f, 0.17, 0.17, H, 0.32, 0.14)
  return f
}
const GEOMETRY: Record<BuildingKind, Face[]> = { house: build('house'), shop: build('shop'), tall: build('tall') }

/** One building, drawn around the centre of its footprint. */
export const BuildingShape = memo(function BuildingShape({ kind, heat, halo }: { kind: BuildingKind; heat: Heat | 'paper'; halo?: boolean }) {
  return (
    <g className={`bld bld-${heat}`}>
      {halo ? <ellipse className="halo" cx="0" cy="-4" rx="88" ry="52" fill="url(#heat-halo)" /> : null}
      {GEOMETRY[kind].map((p, i) => <polygon key={i} className={p.c} points={p.d} />)}
    </g>
  )
})

const FRAME: Record<BuildingKind, string> = { house: '-40 -44 84 76', shop: '-40 -46 80 76', tall: '-40 -68 80 98' }
export const BuildingIcon = memo(function BuildingIcon({ kind, heat, size = 44, halo }: { kind: BuildingKind; heat: Heat | 'paper'; size?: number; halo?: boolean }) {
  return (
    <svg className="bld-icon" width={size} height={size} viewBox={FRAME[kind]} aria-hidden="true">
      <BuildingShape kind={kind} heat={heat} halo={halo} />
    </svg>
  )
})

/** Gradients shared by every scene. Mounted once at the root. */
export const SceneDefs = () => (
  <svg width="0" height="0" className="scene-defs" aria-hidden="true">
    <defs>
      <radialGradient id="heat-halo">
        <stop offset="0" stopColor="var(--halo)" stopOpacity="0.55" />
        <stop offset="0.5" stopColor="var(--halo)" stopOpacity="0.18" />
        <stop offset="1" stopColor="var(--halo)" stopOpacity="0" />
      </radialGradient>
    </defs>
  </svg>
)
