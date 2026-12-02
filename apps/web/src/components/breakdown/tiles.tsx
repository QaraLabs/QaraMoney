import { defineChart } from "@tanstack/charts";
import { treemap } from "@tanstack/charts/hierarchy/treemap";
import { Chart } from "@tanstack/charts/react/tooltip";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useMemo, useRef } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import type { CurrencyInfo } from "#/lib/money.ts";
import { fromUnits } from "#/lib/money.ts";

import { litBy, type BreakdownItem, type BreakdownSlice, type FocusLink } from "./items.ts";
import { SliceTooltip } from "./slice-tooltip.tsx";

// Tiles (DESIGN.md, Charts): a treemap where a tile's area is its amount, in the line's colour at a
// low tint with the name on it when it fits. A category with subcategories is split into them
// inside its own tile, in the tints the donut's outer ring uses; the gap between categories is wider
// than the one inside a category. Hover lifts the tile and its category and dims the rest.

interface TileRow {
  readonly id: string;
  readonly parent: string | null;
  readonly amount: number;
  readonly slice: BreakdownSlice | null;
}

const sliceOfNode = (node: { data: TileRow | null }) => node.data?.slice ?? null;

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
  onActiveChange: (key: string | null) => void;
  link: FocusLink;
}) {
  // The split category the list points at, which has no tile of its own to focus: its
  // subcategories then light together. Read by the focus states as they paint, and set before the
  // focus that repaints them.
  const wholeGroup = useRef<string | null>(null);
  const definition = useMemo(() => {
    const lit = (
      focused: { datum: { data: TileRow | null } },
      node: { data: TileRow | null },
    ): boolean => {
      const slice = sliceOfNode(node);
      const f = sliceOfNode(focused.datum);
      if (slice === null || f === null) return false;
      return wholeGroup.current === null ? litBy(f, slice) : slice.group === wholeGroup.current;
    };
    const root = "\u0000root";
    const rows: TileRow[] = [{ id: root, parent: null, amount: 0, slice: null }];
    for (const item of items) {
      if (item.total.units <= 0) continue;
      const children = item.children.filter((c) => c.total.units > 0);
      // a category that is split is an inner node: only its subcategories are drawn
      rows.push({
        id: item.key,
        parent: root,
        amount: children.length > 0 ? 0 : fromUnits(item.total.units),
        slice: item,
      });
      for (const c of children)
        rows.push({ id: c.key, parent: item.key, amount: fromUnits(c.total.units), slice: c });
    }
    return defineChart({
      marks: [
        treemap(rows, {
          nodeId: "id",
          parentId: "parent",
          value: "amount",
          paddingInner: 2,
          paddingOuter: 2,
          radius: 10,
          inset: 0,
          fill: (node) => sliceOfNode(node)?.color ?? "var(--chart-4)",
          fillOpacity: 0.42,
          label: (node) => sliceOfNode(node)?.label,
          labelFill: "var(--on-surface)",
          labelFontSize: 13,
          labelPadding: 10,
          states: [
            {
              when: (ctx) => !lit(ctx.focus.primary, ctx.datum),
              style: { opacity: 0.45 },
            },
            {
              when: (ctx) => lit(ctx.focus.primary, ctx.datum),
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
          link.current = (key) => {
            const exact = scene.points.find((p) => sliceOfNode(p.datum)?.key === key);
            const sub = scene.points.find((p) => sliceOfNode(p.datum)?.group === key);
            wholeGroup.current = exact === undefined && sub !== undefined ? key : null;
            interaction.setControlledFocus(key === null ? null : (exact ?? sub ?? null), {
              source: "programmatic",
            });
          };
        }}
        onFocusChange={(point) =>
          onActiveChange(point ? (sliceOfNode(point.datum)?.key ?? null) : null)
        }
        renderTooltipBody={({ points }) => {
          // a split category the list points at reads as itself, not as its first subcategory
          const whole = items.find((i) => i.key === wholeGroup.current);
          const slice = whole ?? (points[0] ? sliceOfNode(points[0].datum) : null);
          return slice ? <SliceTooltip slice={slice} currency={currency} tone={tone} /> : null;
        }}
      />
    </ChartFrame>
  );
}
