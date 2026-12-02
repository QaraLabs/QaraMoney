import { crosshair, defineChart, dot, lineY, whenFocused } from "@tanstack/charts";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  chartTheme,
  crosshairRule,
  focusRing,
  grid,
  LINE_WIDTH,
  money,
  tickLabels,
} from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { formatDay } from "#/lib/format-date.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, type CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SpendingDay } from "../-lib/spending.ts";

// Spending this month (DESIGN.md, Overview): the running total of the month's expenses as a line,
// over the month before as a dashed line, day against day. Hover reads out the day: spent that day,
// so far, and the month before by the same day. Clicking a day (or Enter on it) shows its
// transactions in the list below.

interface Point {
  readonly key: string;
  readonly day: number;
  readonly total: number;
  readonly current: SpendingDay;
  readonly previous: SpendingDay | undefined;
}

export function SpendingChart({
  current,
  previous,
  daysInMonth,
  currency,
  monthName,
  previousName,
  onPickDay,
}: {
  current: readonly SpendingDay[];
  previous: readonly SpendingDay[];
  daysInMonth: number;
  currency: CurrencyInfo;
  monthName: string;
  previousName: string;
  onPickDay: (date: string) => void;
}) {
  const locale = useSelector(localeAtom);
  const definition = useMemo(() => {
    const points: Point[] = current.map((c) => ({
      key: c.date,
      day: c.day,
      total: fromUnits(c.total.units),
      current: c,
      previous: previous[c.day - 1],
    }));
    // day against day: a longer month before is cut at this month's last day
    const before = previous
      .filter((p) => p.day <= daysInMonth)
      .map((p) => ({ day: p.day, total: fromUnits(p.total.units) }));
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        decorative(
          lineY(before, {
            x: "day",
            y: "total",
            stroke: money.muted,
            strokeWidth: 1.5,
            strokeDasharray: "4 4",
          }),
        ),
        whenFocused(
          dot(
            points.filter((p) => p.previous),
            {
              x: "day",
              y: (p) => fromUnits(p.previous?.total.units ?? 0),
              r: 3.5,
              fill: "var(--surface)",
              stroke: money.muted,
              strokeWidth: 2,
            },
          ),
          { match: "x" },
        ),
        lineY(points, {
          x: "day",
          y: "total",
          key: "key",
          stroke: money.ink,
          strokeWidth: LINE_WIDTH,
        }),
      ],
      scales: {
        x: {
          scale: scaleLinear().domain([1, daysInMonth]),
          axis: {
            line: false,
            ticks: { size: 0, values: [1, 5, 10, 15, 20, 25, daysInMonth], format: String },
            tickLabels,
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
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, stroke: money.ink },
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [current, previous, daysInMonth, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={220}
        initialWidth={900}
        ariaLabel={m.overview_spending_label({ month: monthName, previous: previousName })}
        onSelect={(point) => {
          const p = point?.datum;
          if (p && "current" in p) onPickDay(p.current.date);
        }}
        renderTooltipBody={({ points }) => {
          const p = points[0]?.datum;
          if (!p || !("current" in p)) return null;
          return (
            <ChartTooltip>
              <ChartTooltipTitle>{formatDay(p.current.date, locale)}</ChartTooltipTitle>
              <ChartTooltipRow>
                <ChartTooltipLabel>{m.overview_spent_that_day()}</ChartTooltipLabel>
                <Amount value={p.current.spent} currency={currency} size="label" />
              </ChartTooltipRow>
              <ChartTooltipRow total>
                <ChartSwatch color={money.ink} />
                <ChartTooltipLabel>{m.overview_spent_so_far()}</ChartTooltipLabel>
                <Amount value={p.current.total} currency={currency} size="label" />
              </ChartTooltipRow>
              {p.previous && (
                <ChartTooltipRow>
                  <ChartSwatch color={money.muted} shape="dashed" />
                  <ChartTooltipLabel>{previousName}</ChartTooltipLabel>
                  <Amount value={p.previous.total} currency={currency} size="label" />
                </ChartTooltipRow>
              )}
            </ChartTooltip>
          );
        }}
      />
    </ChartFrame>
  );
}
