// One- or two-level donut: inner ring = slices, outer ring = each slice's children (same hue, lighter steps).
// Slices are focusable buttons; the caller renders the ranked list next to it as the table view.
import './charts.css'

export interface DonutSlice {
  key: string
  label: string
  value: number
  color: string
  children?: readonly Omit<DonutSlice, 'children' | 'color'>[]
}

export interface DonutProps {
  slices: readonly DonutSlice[]
  label: string
  size?: number
  /** Key of the highlighted slice; a parent key highlights its children too. Keys must be unique across rings. */
  active?: string | null
  onSelect?: (key: string) => void
  onHover?: (key: string | null) => void
  format?: (value: number) => string
}

function arc(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  // a full circle as one arc is degenerate; split it
  if (a1 - a0 >= Math.PI * 2 - 1e-6) return arc(cx, cy, r0, r1, a0, a0 + Math.PI) + arc(cx, cy, r0, r1, a0 + Math.PI, a1)
  const p = (r: number, a: number) => `${(cx + r * Math.sin(a)).toFixed(2)},${(cy - r * Math.cos(a)).toFixed(2)}`
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M${p(r1, a0)}A${r1},${r1} 0 ${large} 1 ${p(r1, a1)}L${p(r0, a1)}A${r0},${r0} 0 ${large} 0 ${p(r0, a0)}Z`
}

export function Donut({ slices, label, size = 220, active = null, onSelect, onHover, format = String }: DonutProps) {
  const total = slices.reduce((s, x) => s + x.value, 0)
  if (total <= 0) return null
  const c = size / 2
  const twoLevel = slices.some(s => s.children?.length)
  const inner = twoLevel ? [c * 0.42, c * 0.7] : [c * 0.6, c]
  const outer = [c * 0.72, c]
  const paths: { key: string; group: string; d: string; color: string; opacity: number; title: string }[] = []
  let a = 0
  for (const s of slices) {
    const a1 = a + (s.value / total) * Math.PI * 2
    paths.push({ key: s.key, group: s.key, d: arc(c, c, inner[0]!, inner[1]!, a, a1), color: s.color, opacity: 1, title: `${s.label}: ${format(s.value)}` })
    let b = a
    s.children?.forEach((ch, i) => {
      const b1 = b + (ch.value / total) * Math.PI * 2
      paths.push({ key: ch.key, group: s.key, d: arc(c, c, outer[0]!, outer[1]!, b, b1), color: s.color, opacity: Math.max(0.35, 0.85 - i * 0.15), title: `${s.label} / ${ch.label}: ${format(ch.value)}` })
      b = b1
    })
    a = a1
  }
  return (
    <svg className={`chart donut${active ? ' has-active' : ''}`} viewBox={`0 0 ${size} ${size}`} width={size} height={size} role="group" aria-label={label}>
      {paths.map(p => (
        <path
          key={p.key}
          d={p.d}
          fill={p.color}
          fillOpacity={p.opacity}
          className={active === p.key || active === p.group ? 'active' : undefined}
          tabIndex={onSelect ? 0 : undefined}
          role={onSelect ? 'button' : undefined}
          aria-label={p.title}
          onClick={() => onSelect?.(p.key)}
          onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect?.(p.key))}
          onMouseEnter={() => onHover?.(p.key)}
          onMouseLeave={() => onHover?.(null)}
          onFocus={() => onHover?.(p.key)}
          onBlur={() => onHover?.(null)}
        >
          <title>{p.title}</title>
        </path>
      ))}
    </svg>
  )
}
