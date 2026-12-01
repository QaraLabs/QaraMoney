// Line (optionally area) over evenly spaced points; scales to its container's width. Hovering a column shows its title.
import './charts.css'

export interface SparklineProps {
  values: readonly number[]
  /** Accessible summary of the whole chart. */
  label: string
  /** Tooltip per point, same length as values. */
  titles?: readonly string[]
  color?: string
  area?: boolean
  height?: number
  /** Draws a zero line when the values cross 0. */
  zero?: boolean
}

export function Sparkline({ values, label, titles, color = 'var(--accent)', area = true, height = 48, zero = true }: SparklineProps) {
  const w = 100
  const n = values.length
  if (n === 0) return null
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const span = max - min || 1
  const x = (i: number) => (n === 1 ? w / 2 : (i / (n - 1)) * w)
  const y = (v: number) => 2 + (1 - (v - min) / span) * (height - 4)
  const line = values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(2)},${y(v).toFixed(2)}`).join('')
  const step = n === 1 ? w : w / (n - 1)
  return (
    <svg className="chart sparkline" viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" width="100%" height={height} role="img" aria-label={label}>
      <title>{label}</title>
      {zero && min < 0 && <line className="grid" x1={0} x2={w} y1={y(0)} y2={y(0)} vectorEffect="non-scaling-stroke" />}
      {area && <path d={`${line}L${x(n - 1)},${y(min)}L${x(0)},${y(min)}Z`} fill={color} opacity={0.12} />}
      <path d={line} fill="none" stroke={color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      {titles?.map((t, i) => (
        <rect key={i} className="hit" x={x(i) - step / 2} width={step} y={0} height={height}>
          <title>{t}</title>
        </rect>
      ))}
    </svg>
  )
}
