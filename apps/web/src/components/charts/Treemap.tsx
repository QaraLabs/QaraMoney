// Treemap tiles (squarified layout from @qaramoney/domain), positioned in % of a box with a fixed aspect ratio.
import { squarify } from '@qaramoney/domain'
import './charts.css'

export interface Tile {
  key: string
  label: string
  value: number
  color: string
  /** Second line, e.g. the formatted amount. */
  detail?: string
}

export function Treemap({ tiles, label, ratio = 16 / 9, active, onSelect, onHover }: {
  tiles: readonly Tile[]
  label: string
  /** Width / height of the box. */
  ratio?: number
  active?: string | null
  onSelect?: (key: string) => void
  onHover?: (key: string | null) => void
}) {
  const rects = squarify(tiles.map(t => t.value), ratio, 1)
  return (
    <div className={`treemap${active ? ' has-active' : ''}`} style={{ aspectRatio: ratio }} role="group" aria-label={label}>
      {tiles.map((t, i) => {
        const r = rects[i]!
        if (r.w <= 0) return null
        const title = `${t.label}${t.detail ? `: ${t.detail}` : ''}`
        return (
          <button
            key={t.key}
            type="button"
            className={[active === t.key && 'active', (r.w / ratio < 0.09 || r.h < 0.14) && 'tiny'].filter(Boolean).join(' ') || undefined}
            style={{ left: `${(r.x / ratio) * 100}%`, top: `${r.y * 100}%`, width: `${(r.w / ratio) * 100}%`, height: `${r.h * 100}%`, background: t.color }}
            title={title}
            aria-label={title}
            onClick={() => onSelect?.(t.key)}
            onMouseEnter={() => onHover?.(t.key)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(t.key)}
            onBlur={() => onHover?.(null)}
          >
            <span className="tile-label">{t.label}</span>
            {t.detail && <span className="tile-detail">{t.detail}</span>}
          </button>
        )
      })}
    </div>
  )
}
