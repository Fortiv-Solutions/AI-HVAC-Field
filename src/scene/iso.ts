/** Isometric projection. x runs right and down, y runs left and down, z runs up. */
export type P3 = readonly [number, number, number]
const r = (n: number) => Math.round(n * 100) / 100
export const project = (x: number, y: number, z: number, u: number): [number, number] => [r((x - y) * 0.866 * u), r((x + y) * 0.5 * u - z * u)]
export const poly = (pts: P3[], u: number) => pts.map((p) => project(p[0], p[1], p[2], u).join(',')).join(' ')

/** The three visible faces of a box: top, left (+y) and right (+x). */
export function box(x: number, y: number, z: number, w: number, d: number, h: number) {
  const x0 = x - w / 2, x1 = x + w / 2, y0 = y - d / 2, y1 = y + d / 2, z1 = z + h
  return {
    top: [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]] as P3[],
    left: [[x0, y1, z], [x1, y1, z], [x1, y1, z1], [x0, y1, z1]] as P3[],
    right: [[x1, y0, z], [x1, y1, z], [x1, y1, z1], [x1, y0, z1]] as P3[],
  }
}
export const ring = (x: number, y: number, z: number, rad: number, n = 20): P3[] =>
  Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2
    return [x + Math.cos(a) * rad, y + Math.sin(a) * rad, z] as P3
  })
