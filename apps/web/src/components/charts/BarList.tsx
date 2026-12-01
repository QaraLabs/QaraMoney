// Horizontal bars on one shared scale, each with its label and formatted value (so colour is never the only cue).
import './charts.css'

export interface Bar {
  label: string
  value: number
  /** Text shown at the end of the row. */
  display: string
  color?: string
}

export function BarList({ bars, label }: { bars: readonly Bar[]; label: string }) {
  const max = Math.max(1, ...bars.map(b => Math.abs(b.value)))
  return (
    <div className="bars" role="list" aria-label={label}>
      {bars.map(b => (
        <div key={b.label} className="bar-row" role="listitem">
          <span className="muted">{b.label}</span>
          <span className="bar-track" aria-hidden>
            <span className="bar-fill" style={{ display: 'block', width: `${(Math.abs(b.value) / max) * 100}%`, background: b.color ?? 'var(--accent)' }} />
          </span>
          <span className="num">{b.display}</span>
        </div>
      ))}
    </div>
  )
}
