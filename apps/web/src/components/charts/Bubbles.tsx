// Packed circles (layout from @qaramoney/domain): one bubble per group, area proportional to its share.
import { packCircles } from '@qaramoney/domain'
import type { Tile } from './Treemap.tsx'
import './charts.css'

export function Bubbles({ items, label, width = 480, height = 300, active, onSelect, onHover }: {
  items: readonly Tile[]
  label: string
  width?: number
  height?: number
  active?: string | null
  onSelect?: (key: string) => void
  onHover?: (key: string | null) => void
}) {
  const circles = packCircles(items.map(t => t.value), width, height)
  return (
    <svg className={`chart bubbles${active ? ' has-active' : ''}`} viewBox={`0 0 ${width} ${height}`} width="100%" role="group" aria-label={label}>
      {items.map((t, i) => {
        const c = circles[i]!
        if (c.r <= 0) return null
        const title = `${t.label}${t.detail ? `: ${t.detail}` : ''}`
        return (
          <g
            key={t.key}
            className={active === t.key ? 'active' : undefined}
            role="button"
            tabIndex={0}
            aria-label={title}
            onClick={() => onSelect?.(t.key)}
            onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onSelect?.(t.key))}
            onMouseEnter={() => onHover?.(t.key)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(t.key)}
            onBlur={() => onHover?.(null)}
          >
            <title>{title}</title>
            <circle cx={c.x} cy={c.y} r={Math.max(0, c.r - 1.5)} fill={t.color} />
            {c.r >= 26 && (
              <text x={c.x} y={c.y} textAnchor="middle">
                <tspan x={c.x} dy={t.detail ? '-0.2em' : '0.35em'} className="bubble-label">
                  {t.label.length > c.r / 4 ? `${t.label.slice(0, Math.max(3, Math.floor(c.r / 4) - 1))}…` : t.label}
                </tspan>
                {t.detail && (
                  <tspan x={c.x} dy="1.2em">
                    {t.detail}
                  </tspan>
                )}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}
