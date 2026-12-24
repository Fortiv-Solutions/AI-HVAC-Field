import { useEffect, useRef, useState } from 'react'
import { compactMoney } from '@/lib/format'

export interface Bar { id: string; label: string; value: number; note?: string }

function ticks(max: number) {
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(Math.max(1, raw)))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw && s % 1 === 0) ?? mag * 10
  const top = Math.max(1, Math.ceil(max / step)) * step
  return Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step)
}

/** Columns from one baseline. Hover or focus reads a column; choosing one filters the page. */
export function BarChart({ bars, format, axis = compactMoney, height = 236, selected, onSelect, label }: { bars: Bar[]; format: (n: number) => string; axis?: (n: number) => string; height?: number; selected?: string | null; onSelect?: (id: string) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(720)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width))
    if (ref.current) ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])
  const t = ticks(Math.max(...bars.map((b) => b.value), 1))
  const top = t[t.length - 1]
  const L = 44, T = 22, B = 26
  const H = height - T - B
  const band = (w - L) / bars.length
  const bw = Math.min(24, band * 0.62)
  const y = (v: number) => T + H - (v / top) * H
  const peak = bars.reduce((m, b, i) => (b.value > bars[m].value ? i : m), 0)
  const every = band < 38 ? 2 : 1
  return (
    <div className="chart" ref={ref} style={{ padding: 0 }}>
      <svg width={w} height={height} role="group" aria-label={label}>
        {t.map((v) => <g key={v}><line className="grid-line" x1={L} x2={w} y1={y(v)} y2={y(v)} /><text x={L - 10} y={y(v) + 4} textAnchor="end">{axis(v)}</text></g>)}
        {bars.map((b, i) => {
          const x = L + band * i + (band - bw) / 2, by = y(b.value), h = T + H - by, r = Math.min(4, h)
          const dim = selected ? selected !== b.id : hover !== null && hover !== i
          return (
            <g key={b.id}>
              {h > 0 ? <path className={dim ? 'bar dim' : 'bar'} d={`M${x} ${T + H}V${by + r}Q${x} ${by} ${x + r} ${by}H${x + bw - r}Q${x + bw} ${by} ${x + bw} ${by + r}V${T + H}Z`} /> : null}
              {i === peak && b.value > 0 ? <text className="val" x={x + bw / 2} y={by - 7} textAnchor="middle">{axis(b.value)}</text> : null}
              {(bars.length - 1 - i) % every === 0 ? <text x={x + bw / 2} y={height - 6} textAnchor="middle">{b.label}</text> : null}
              <rect className="hit" x={L + band * i} y={T} width={band} height={H + B} tabIndex={0} role={onSelect ? 'button' : 'img'} aria-pressed={onSelect ? selected === b.id : undefined} aria-label={`${b.label}: ${format(b.value)}${b.note ? `, ${b.note}` : ''}`}
                onPointerEnter={() => setHover(i)} onPointerLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} onClick={() => onSelect?.(b.id)} onKeyDown={(e) => { if (onSelect && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelect(b.id) } }} />
            </g>
          )
        })}
      </svg>
      {hover !== null && bars[hover] ? <div className="chart-tip" style={{ left: Math.min(w - 70, Math.max(80, L + band * (hover + 0.5))), top: y(bars[hover].value) - 8 }}><span className="strong">{format(bars[hover].value)}</span> <span className="muted">{bars[hover].label}{bars[hover].note ? `, ${bars[hover].note}` : ''}</span></div> : null}
    </div>
  )
}
