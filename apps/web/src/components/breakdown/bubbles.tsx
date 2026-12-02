import { defineChart, dot, text } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleOrdinal } from "@tanstack/charts/scales/ordinal";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { packBounds, packCircles } from "#/lib/bubble-pack.ts";
import type { CurrencyInfo } from "#/lib/money.ts";
import { fromUnits } from "#/lib/money.ts";

import type { BreakdownItem, FocusLink } from "./items.ts";
import { SliceTooltip } from "./slice-tooltip.tsx";

// Bubbles (DESIGN.md, Charts): one circle per line, its area the amount, packed into a cluster
// (`packCircles`). The packing is laid out in pixels of the chart's own size, so the definition
// is responsive and its scales map pixels one to one (no guides, no margin: the plot is the
// surface). A circle large enough carries its name. Bubbles are categories only: a subcategory
// hovered in the list lights its category's bubble.

interface Bubble {
  readonly item: BreakdownItem;
  readonly x: number;
  readonly y: number;
  readonly r: number;
}

const HEIGHT = 300;

export function Bubbles({
  items,
  label,
  currency,
  tone,
  onActiveChange,
  link,
}: {
  items: readonly BreakdownItem[];
  label: string;
  currency: CurrencyInfo;
  tone: "income" | "plain";
  onActiveChange: (key: string | null) => void;
  link: FocusLink;
}) {
  const definition = useMemo(() => {
    const positive = items.filter((i) => i.total.units > 0);
    // area proportional to the amount
    const packed = packCircles(
      positive.map((i) => Math.sqrt(fromUnits(i.total.units))),
      { gap: 6, stretch: 2.2 },
    );
    const box = packBounds(packed);
    return defineChart(
      ({ width, height }) => {
        const scale = Math.min(
          (width - 8) / Math.max(1, box.maxX - box.minX),
          (height - 8) / Math.max(1, box.maxY - box.minY),
        );
        const cx = width / 2 - ((box.minX + box.maxX) / 2) * scale;
        const cy = height / 2 - ((box.minY + box.maxY) / 2) * scale;
        const bubbles: Bubble[] = packed.flatMap((c) => {
          const item = positive[c.index];
          return item ? [{ item, x: cx + c.x * scale, y: cy + c.y * scale, r: c.r * scale }] : [];
        });
        const named = bubbles.filter((b) => b.r >= 30);
        return {
          marks: [
            dot(bubbles, {
              x: "x",
              y: "y",
              r: "r",
              key: (b: Bubble) => b.item.key,
              color: (b: Bubble) => b.item.key,
              fillOpacity: 0.42,
              states: [
                {
                  when: (ctx) => ctx.focus.primary.datum.item.group !== ctx.datum.item.group,
                  style: { opacity: 0.45 },
                },
                {
                  when: (ctx) => ctx.focus.primary.datum.item.group === ctx.datum.item.group,
                  style: { fillOpacity: 0.8 },
                },
              ],
            }),
            decorative(
              text(named, {
                x: "x",
                y: "y",
                text: (b) => b.item.label,
                fill: "var(--on-surface)",
                fontSize: 13,
                fontWeight: 500,
              }),
            ),
          ],
          scales: {
            x: { scale: scaleLinear().domain([0, width]) },
            y: { scale: scaleLinear().domain([height, 0]) },
          },
          // each line keeps its own colour: an ordinal scale from its key to that colour
          color: {
            scale: scaleOrdinal<string, string>()
              .domain(bubbles.map((b) => b.item.key))
              .range(bubbles.map((b) => b.item.color)),
          },
          guides: false,
          margin: 0,
        };
      },
      {
        focusRing: false,
        tooltip: { use: tooltip, portal, anchor: "point", placement: ["right", "left", "top"] },
      },
    );
  }, [items]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={HEIGHT}
        initialWidth={560}
        ariaLabel={label}
        onRender={({ scene, interaction }) => {
          link.current = (key) =>
            interaction.setControlledFocus(
              key === null
                ? null
                : (scene.points.find(
                    (p) =>
                      p.datum.item.key === key || p.datum.item.children.some((c) => c.key === key),
                  ) ?? null),
              { source: "programmatic" },
            );
        }}
        onFocusChange={(point) => onActiveChange(point?.datum.item.key ?? null)}
        renderTooltipBody={({ points }) => {
          const bubble = points[0]?.datum;
          return bubble && "item" in bubble ? (
            <SliceTooltip slice={bubble.item} currency={currency} tone={tone} />
          ) : null;
        }}
      />
    </ChartFrame>
  );
}
