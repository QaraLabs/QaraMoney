import { defineChart } from "@tanstack/charts";
import { pie, polar, radialArc } from "@tanstack/charts/polar";
import { Chart } from "@tanstack/charts/react";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { fromUnits } from "#/lib/money.ts";

import type { BreakdownItem, BreakdownSlice, FocusLink } from "./items.ts";

// The donut (DESIGN.md, Charts): categories on the inner ring, their subcategories on the outer ring
// in a lighter tint of the same colour, each subcategory inside its parent's angle. Hovering any
// slice dims every other line, both rings; the readout is in the centre, drawn by the block.
// Lines that net to zero or below (a month of refunds) have no angle to draw and are left out of
// the ring; they stay in the list.

const dimOthers = [
  {
    when: (ctx: { datum: BreakdownSlice; focus: { primary: { datum: BreakdownSlice } } }) =>
      ctx.focus.primary.datum.group !== ctx.datum.group,
    style: { opacity: 0.3 },
  },
];

export function Donut({
  items,
  size,
  label,
  onActiveChange,
  link,
}: {
  items: readonly BreakdownItem[];
  size: number;
  label: string;
  onActiveChange: (group: string | null) => void;
  link: FocusLink;
}) {
  const definition = useMemo(() => {
    const amount = (s: BreakdownSlice) => fromUnits(s.total.units);
    const positive = items.filter((i) => i.total.units > 0);
    const inner = pie(
      positive.map((i) => ({ ...i, amount: amount(i) })),
      { value: "amount" },
    );
    const outer = inner.flatMap((slice) =>
      pie(
        slice.children.filter((c) => c.total.units > 0).map((c) => ({ ...c, amount: amount(c) })),
        { value: "amount", startAngle: slice.startAngle, endAngle: slice.endAngle },
      ),
    );
    return defineChart({
      marks: [
        polar({
          scales: { angle: null, radius: null },
          marks: [
            radialArc(inner, {
              id: "groups",
              key: "key",
              innerRadius: ({ radius }) => radius * 0.66,
              outerRadius: ({ radius }) => radius * 0.88,
              padAngle: () => 0.012,
              cornerRadius: 3,
              fill: (s) => s.color,
              states: dimOthers,
            }),
            radialArc(outer, {
              id: "children",
              key: "key",
              innerRadius: ({ radius }) => radius * 0.91,
              outerRadius: ({ radius }) => radius,
              padAngle: () => 0.012,
              cornerRadius: 2,
              fill: (s) => s.color,
              fillOpacity: 0.5,
              states: dimOthers,
            }),
          ],
        }),
      ],
      scales: { x: null, y: null },
      guides: false,
      margin: 0,
      focusRing: false,
    });
  }, [items]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        width={size}
        height={size}
        ariaLabel={label}
        onRender={({ scene, interaction }) => {
          link.current = (group) =>
            interaction.setControlledFocus(
              group === null ? null : (scene.points.find((p) => p.datum.group === group) ?? null),
              { source: "programmatic" },
            );
        }}
        onFocusChange={(point) => onActiveChange(point?.datum.group ?? null)}
      />
    </ChartFrame>
  );
}
