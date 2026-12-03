import { barY, defineChart } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { chartTheme, plotMargin, tickLabels } from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import type { StripMonth } from "#/lib/breakdown.ts";
import { formatMonth } from "#/lib/format-date.ts";
import { formatAxisDate } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, type CurrencyInfo } from "#/lib/money.ts";
import type { Month } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

// The months around the one on show as small bars (DESIGN.md, Breakdown): the chosen month in full
// ink, the rest quieter. A bar is a way to that month: click it, or move to it with the arrow keys
// and press Enter.

export function MonthStrip({
  strip,
  selected,
  tone,
  currency,
  onPick,
}: {
  strip: readonly StripMonth[];
  selected: Month;
  tone: "income" | "plain";
  currency: CurrencyInfo;
  onPick: (month: Month) => void;
}) {
  const locale = useSelector(localeAtom);
  const definition = useMemo(() => {
    const rows = strip.map((s) => ({ ...s, value: Math.max(0, fromUnits(s.total.units)) }));
    const label = (month: string) =>
      formatAxisDate(new Date(`${month}-01T00:00:00Z`), locale, "month");
    return defineChart({
      marks: [
        barY(rows, {
          x: "month",
          y: "value",
          key: "month",
          fill: (r) => (r.month === selected ? "var(--chart-1)" : "var(--chart-3)"),
          radius: 4,
          states: [{ when: { focus: "primary" }, style: { fill: "var(--chart-2)" } }],
        }),
      ],
      scales: {
        x: {
          scale: () => scaleBand<string>().padding(0.32),
          axis: {
            line: false,
            ticks: { size: 0, format: label },
            tickLabels: {
              ...tickLabels,
              fontWeight: ({ value }: { value: string }) => (value === selected ? 600 : undefined),
            },
          },
        },
        y: { scale: scaleLinear, axis: false },
      },
      // no y axis, so no gutter; the x labels keep the shared band, so the bars never move
      margin: { ...plotMargin, left: 0, right: 0 },
      theme: chartTheme,
      focusRing: false,
      tooltip: { use: tooltip, portal, anchor: "point", placement: ["top", "bottom"] },
    });
  }, [strip, selected, locale]);

  return (
    <ChartFrame>
      <Chart
        definition={definition}
        height={112}
        initialWidth={720}
        ariaLabel={m.analytics_strip_label()}
        onSelect={(point) => point && onPick(point.datum.month)}
        renderTooltipBody={({ points }) => {
          const s = points[0]?.datum;
          return s ? (
            <ChartTooltip>
              <ChartTooltipTitle>{formatMonth(s.month, locale)}</ChartTooltipTitle>
              <ChartTooltipRow>
                <ChartTooltipLabel>{m.savings_total()}</ChartTooltipLabel>
                <Amount value={s.total} currency={currency} tone={tone} size="label" />
              </ChartTooltipRow>
            </ChartTooltip>
          ) : null;
        }}
      />
    </ChartFrame>
  );
}
