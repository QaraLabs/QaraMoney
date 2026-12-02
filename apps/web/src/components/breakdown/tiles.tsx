import { defineChart } from "@tanstack/charts";
import { treemap } from "@tanstack/charts/hierarchy/treemap";
import { Chart } from "@tanstack/charts/react/tooltip";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import type { CurrencyInfo } from "#/lib/money.ts";
import { fromUnits } from "#/lib/money.ts";

import type { BreakdownItem, FocusLink } from "./items.ts";
import { SliceTooltip } from "./slice-tooltip.tsx";

// Tiles (DESIGN.md, Charts): a treemap where a tile's area is its amount, in the line's colour at a
// low tint with the name on it when it fits. Hover lifts the tile and dims the rest.

export interface TileRow {
  readonly id: string;
  readonly parent: string | null;
  readonly amount: number;
  readonly item: BreakdownItem | null;
}

export const tileGroup = (node: { data: TileRow | null }) => node.data?.item?.group ?? "";

export function Tiles({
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
  onActiveChange: (group: string | null) => void;
  link: FocusLink;
}) {
  const definition = useMemo(() => {
    const rows: TileRow[] = [
      { id: "\u0000root", parent: null, amount: 0, item: null },
      ...items
        .filter((i) => i.total.units > 0)
        .map((i) => ({
          id: i.key,
          parent: "\u0000root",
          amount: fromUnits(i.total.units),
          item: i,
        })),
    ];
    return defineChart({
      marks: [
        treemap(rows, {
          nodeId: "id",
          parentId: "parent",
          value: "amount",
          paddingInner: 4,
          radius: 10,
          inset: 0,
          fill: (node) => node.data?.item?.color ?? "var(--chart-4)",
          fillOpacity: 0.42,
          label: (node) => node.data?.item?.label,
          labelFill: "var(--on-surface)",
          labelFontSize: 13,
          labelPadding: 10,
          states: [
            {
              when: (ctx) => tileGroup(ctx.focus.primary.datum) !== tileGroup(ctx.datum),
              style: { opacity: 0.45 },
            },
            {
              when: (ctx) => tileGroup(ctx.focus.primary.datum) === tileGroup(ctx.datum),
              style: { fillOpacity: 0.8 },
            },
          ],
        }),
      ],
      scales: { x: null, y: null },
      guides: false,
      margin: 0,
      focusRing: false,
      tooltip: { use: tooltip, portal, anchor: "pointer", placement: ["right", "left", "top"] },
    });
  }, [items]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={300}
        initialWidth={560}
        ariaLabel={label}
        onRender={({ scene, interaction }) => {
          link.current = (group) =>
            interaction.setControlledFocus(
              group === null
                ? null
                : (scene.points.find((p) => tileGroup(p.datum) === group) ?? null),
              { source: "programmatic" },
            );
        }}
        onFocusChange={(point) => onActiveChange(point ? tileGroup(point.datum) : null)}
        renderTooltipBody={({ points }) => {
          const item = points[0]?.datum.data?.item;
          return item ? <SliceTooltip slice={item} currency={currency} tone={tone} /> : null;
        }}
      />
    </ChartFrame>
  );
}
