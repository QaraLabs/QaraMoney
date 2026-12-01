// Stacked columns on one scale, one button per column (e.g. a month). Used for the trend and the compact month strip.
// Plain HTML boxes sized in %, so it stretches to its container without distorting text.
import './charts.css'

export interface ColumnSeries {
  key: string
  label: string
  color: string
  /** One value per column; negatives are drawn as 0. */
  values: readonly number[]
}

export interface ColumnsProps {
  series: readonly ColumnSeries[]
  /** Short label under each column. */
  labels: readonly string[]
  /** Accessible name / tooltip per column. */
  titles: readonly string[]
  label: string
  active?: number
  onSelect?: (index: number) => void
  height?: number
  /** Dashed horizontal line, e.g. the average. */
  reference?: { value: number; label: string }
  compact?: boolean
}

export function Columns({ series, labels, titles, label, active, onSelect, height = 220, reference, compact = false }: ColumnsProps) {
  const sums = labels.map((_, i) => series.reduce((s, x) => s + Math.max(0, x.values[i] ?? 0), 0))
  const max = Math.max(1, ...sums, reference?.value ?? 0)
  return (
    <div className={`columns${compact ? ' compact' : ''}`} role="group" aria-label={label}>
      <div className="columns-plot" style={{ height }}>
        {reference && reference.value > 0 && (
          <div className="columns-ref" style={{ bottom: `${(reference.value / max) * 100}%` }} title={reference.label}>
            {!compact && <span>{reference.label}</span>}
          </div>
        )}
        {labels.map((_, i) => (
          <button key={i} type="button" className="column" aria-pressed={active === i} aria-label={titles[i]} title={titles[i]} onClick={() => onSelect?.(i)} disabled={!onSelect}>
            <span className="column-stack" style={{ height: `${(sums[i]! / max) * 100}%` }}>
              {series.map(s => {
                const v = Math.max(0, s.values[i] ?? 0)
                return v > 0 ? <span key={s.key} style={{ flexGrow: v, background: s.color }} /> : null
              })}
            </span>
          </button>
        ))}
      </div>
      <div className="columns-labels" aria-hidden>
        {labels.map((l, i) => (
          <span key={i} className={active === i ? 'active' : undefined}>
            {l}
          </span>
        ))}
      </div>
    </div>
  )
}
