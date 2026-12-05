import { crosshair, defineChart, dot, lineY } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartLegend, ChartLegendItem } from "#/components/charts/chart-legend.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  chartTheme,
  crosshairRule,
  focusRing,
  grid,
  LINE_WIDTH,
  money,
  plotMargin,
  tickLabels,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import type { BreakdownKind } from "#/lib/breakdown.ts";
import { formatDay } from "#/lib/format-date.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, type CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { PaceDay } from "../-lib/budget.ts";

// The month's actual against its plan (DESIGN.md, Plans): both as running totals, day by day. The
// actual line stops at today, marked with a dot; the plan is solid up to today and dashed for the days still ahead.
// Hover reads out the day: the plan by then and, up to today, the actual.

type Series = "actual" | "plan";

interface Point {
  readonly key: string;
  readonly day: number;
  readonly date: string;
  readonly plan: number;
  readonly actual: number;
  readonly pace: PaceDay;
}

const PLAN_DASH = "4 4";

export function BudgetPaceChart({
  pace,
  kind,
  currency,
  monthName,
}: {
  pace: readonly PaceDay[];
  kind: BreakdownKind;
  currency: CurrencyInfo;
  monthName: string;
}) {
  const locale = useSelector(localeAtom);
  const [off, setOff] = useState<ReadonlySet<Series>>(new Set());
  const ink = kind === "income" ? money.income : money.ink;
  const actualName = kind === "income" ? m.plan_budget_received() : m.plan_budget_spent();
  const dashed = pace.some((p) => !p.actual);

  const definition = useMemo(() => {
    const points: Point[] = pace.map((p) => ({
      key: p.date,
      day: p.day,
      date: p.date,
      plan: fromUnits(p.plan.units),
      actual: fromUnits(p.actual?.units ?? 0),
      pace: p,
    }));
    const past = points.filter((p) => p.pace.actual);
    const ahead = points.filter((p) => !p.pace.actual);
    const last = past.at(-1);
    // today, in a month in progress: where the actual stops and the plan turns dashed
    const today = ahead.length > 0 ? last : undefined;
    const days = points.length;
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        ...(off.has("plan")
          ? []
          : [
              lineY(past, {
                x: "day",
                y: "plan",
                key: "key",
                stroke: money.muted,
                strokeWidth: LINE_WIDTH,
              }),
              // the dashed line picks up where the solid one ends
              ...(last && ahead[0]
                ? [
                    decorative(
                      lineY([last, ahead[0]], {
                        x: "day",
                        y: "plan",
                        stroke: money.muted,
                        strokeWidth: LINE_WIDTH,
                        strokeDasharray: PLAN_DASH,
                      }),
                    ),
                  ]
                : []),
              lineY(ahead, {
                x: "day",
                y: "plan",
                key: "key",
                stroke: money.muted,
                strokeWidth: LINE_WIDTH,
                strokeDasharray: PLAN_DASH,
              }),
            ]),
        ...(off.has("actual")
          ? []
          : [
              lineY(past, {
                x: "day",
                y: "actual",
                key: "key",
                stroke: ink,
                strokeWidth: LINE_WIDTH,
              }),
              ...(today
                ? [decorative(dot([today], { x: "day", y: "actual", r: 3.5, fill: ink }))]
                : []),
            ]),
      ],
      scales: {
        x: {
          scale: scaleLinear().domain([1, days]),
          axis: {
            line: false,
            ticks: {
              size: 0,
              values: [1, 5, 10, 15, 20, 25, days],
              // the date's day of the month: a month that starts on the 25th reads 25, 26, … 1, 2
              format: (value: number) => String(Number(points[value - 1]?.date.slice(8) ?? value)),
            },
            tickLabels: { ...tickLabels, thin: true },
          },
        },
        y: {
          scale: scaleLinear,
          nice: true,
          grid,
          axis: {
            line: false,
            ticks: { size: 0, count: 4, format: (v: number) => formatCompact(v, locale) },
            tickLabels,
          },
        },
      },
      margin: plotMargin,
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, stroke: ink },
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [pace, off, ink, locale]);

  const toggle = (series: Series, shown: boolean) =>
    setOff((prev) => {
      const next = new Set(prev);
      if (shown) next.delete(series);
      else next.add(series);
      return next;
    });

  return (
    <div className="flex flex-col gap-3">
      <ChartLegend aria-label={m.chart_legend()}>
        <ChartLegendItem
          color={ink}
          pressed={!off.has("actual")}
          onPressedChange={(shown) => toggle("actual", shown)}
        >
          {actualName}
        </ChartLegendItem>
        <ChartLegendItem
          color={money.muted}
          shape={dashed ? "dashed" : "line"}
          pressed={!off.has("plan")}
          onPressedChange={(shown) => toggle("plan", shown)}
        >
          {m.plan_budget_planned()}
        </ChartLegendItem>
      </ChartLegend>
      <ChartFrame>
        <Chart
          definition={definition}
          height={200}
          initialWidth={900}
          ariaLabel={m.plan_budget_pace_label({ actual: actualName, month: monthName })}
          renderTooltipBody={({ points }) => {
            const p = points[0]?.datum;
            if (!p || !("pace" in p)) return null;
            return (
              <ChartTooltip>
                <ChartTooltipTitle>{formatDay(p.pace.date, locale)}</ChartTooltipTitle>
                {p.pace.actual && (
                  <ChartTooltipRow>
                    <ChartSwatch color={ink} />
                    <ChartTooltipLabel>{actualName}</ChartTooltipLabel>
                    <Amount value={p.pace.actual} currency={currency} size="label" />
                  </ChartTooltipRow>
                )}
                <ChartTooltipRow>
                  <ChartSwatch color={money.muted} shape={p.pace.actual ? undefined : "dashed"} />
                  <ChartTooltipLabel>{m.plan_budget_planned()}</ChartTooltipLabel>
                  <Amount value={p.pace.plan} currency={currency} size="label" />
                </ChartTooltipRow>
              </ChartTooltip>
            );
          }}
        />
      </ChartFrame>
    </div>
  );
}
