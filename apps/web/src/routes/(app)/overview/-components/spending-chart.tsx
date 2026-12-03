import {
  crosshair,
  defineChart,
  dot,
  lineY,
  ruleX,
  whenFocused,
  type ChartInteractionController,
  type ChartPoint,
} from "@tanstack/charts";
import { controlledSignal } from "@tanstack/charts/interaction/signal";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { keyedSelection, whenSelected } from "@tanstack/charts/selection";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { XIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useSelector } from "@tanstack/react-store";
import { useMemo, useRef, useState } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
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
import { Button } from "#/components/ui/button.tsx";
import { formatDay, formatShortDate } from "#/lib/format-date.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, negate, type CurrencyInfo } from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import type { PlannedDay, SpendingDay } from "../-lib/spending.ts";

// Spending this month (DESIGN.md, Overview): the running total of the month's expenses as a line,
// over the month before as a dashed line, day against day. Hover reads out the day: spent that day,
// so far, and the month before by the same day.
//
// Clicking a day (or Enter on it) selects it, and the list below shows its transactions. The
// selection is the URL's `day`, held here through the library's keyed selection: a solid rule at
// the day, a filled dot on the line, its tick in bold, and a pinned read-out with a clear button
// beside the rule. Hover still draws its lighter crosshair and tooltip on top. Clicking the day
// again, Esc in the chart and the read-out's × clear it; while a day is selected the arrow keys
// move it.
//
// In the current or a coming month, the days ahead continue as a dotted line: what was spent plus
// the expenses ZenMoney's planned operations still hold, and hovering such a day reads out the
// plan through it: expenses, income and the net moved to savings.
//
// The solid line stops at today. Its end is marked as today: a filled dot on the line and a "Today"
// tick under it, so the chart reads as a month in progress. A selected today keeps the selection's
// marks alone.

/** The plan's dots: shorter than the month before's dashes, so the two read apart. */
const PLAN_DASH = "2 4";

interface Point {
  readonly key: string;
  readonly day: number;
  readonly total: number;
  readonly date: string;
  /** A day that has happened; a day ahead has its plan instead. */
  readonly current: SpendingDay | undefined;
  readonly planned: PlannedDay | undefined;
  readonly previous: SpendingDay | undefined;
}

export function SpendingChart({
  current,
  planned,
  previous,
  daysInMonth,
  currency,
  monthName,
  previousName,
  day,
  onDayChange,
}: {
  current: readonly SpendingDay[];
  /** The days ahead by the plan, after the last of `current`; empty for a month that has ended. */
  planned: readonly PlannedDay[];
  previous: readonly SpendingDay[];
  daysInMonth: number;
  currency: CurrencyInfo;
  monthName: string;
  previousName: string;
  /** The selected day, as the URL holds it. */
  day: string | undefined;
  onDayChange: (date: string | undefined) => void;
}) {
  const locale = useSelector(localeAtom);
  const frame = useRef<HTMLDivElement>(null);
  // the chart's own focus, so the arrow keys can carry the selection to the day they reach
  const focused = useRef<Point | null>(null);
  const interaction = useRef<ChartInteractionController<Point, number, number> | null>(null);
  const pinPoint = useRef<ChartPoint<Point, number, number> | null>(null);
  // where the selected day sits in the plot, measured from the rendered scene
  const [pin, setPin] = useState<{ x: number; top: number; width: number } | null>(null);
  const selected = current.find((c) => c.date === day);
  const selectedPlan = selected ? undefined : planned.find((p) => p.date === day);
  const pinned = selected
    ? { date: selected.date, amount: selected.spent, label: m.overview_pin_that_day() }
    : selectedPlan
      ? { date: selectedPlan.date, amount: selectedPlan.expenses, label: m.overview_pin_planned() }
      : undefined;
  const select = (date: string | undefined) => {
    if (date !== day) onDayChange(date);
  };

  const definition = useMemo(() => {
    const points: Point[] = current.map((c) => ({
      key: c.date,
      day: c.day,
      total: fromUnits(c.total.units),
      date: c.date,
      current: c,
      planned: undefined,
      previous: previous[c.day - 1],
    }));
    // the last day that happened is the first one of the plan; its plan is the line's first step
    // ahead, so the dotted line starts where the solid one ends
    const last = points.at(-1);
    const ahead: Point[] = planned
      .filter((p) => p.day > (last?.day ?? 0))
      .map((p) => ({
        key: p.date,
        day: p.day,
        total: fromUnits(p.total.units),
        date: p.date,
        current: undefined,
        planned: p,
        previous: previous[p.day - 1],
      }));
    const all = [...points, ...ahead];
    const first = ahead[0];
    // day against day: a longer month before is cut at this month's last day
    const before = previous
      .filter((p) => p.day <= daysInMonth)
      .map((p) => ({ day: p.day, total: fromUnits(p.total.units) }));
    const chosen = all.find((p) => p.key === day);
    const today = last?.key === isoDate(new Date()) ? last : undefined;
    // the definition is rebuilt with the accepted day; picking the selected day again clears it
    const selection = keyedSelection<Point, string, number, number>({
      selected: controlledSignal(day ?? null, (next, { reason }) =>
        onDayChange(reason.type === "select" && next !== day ? (next ?? undefined) : undefined),
      ),
      key: (p) => p.key,
    });
    const marked = [chosen?.day, today?.day].filter((d) => d !== undefined);
    const regular = [1, 5, 10, 15, 20, 25, daysInMonth];
    const ticks = [...regular, ...marked.filter((d) => !regular.includes(d))];
    return defineChart({
      marks: [
        ...(chosen
          ? [decorative(ruleX([chosen.day], { stroke: money.muted, strokeWidth: 1.5 }))]
          : []),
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
            all.filter((p) => p.previous),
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
        ...(last && first
          ? [
              decorative(
                lineY([last, first], {
                  x: "day",
                  y: "total",
                  stroke: money.ink,
                  strokeWidth: LINE_WIDTH,
                  strokeDasharray: PLAN_DASH,
                }),
              ),
            ]
          : []),
        lineY(ahead, {
          x: "day",
          y: "total",
          key: "key",
          stroke: money.ink,
          strokeWidth: LINE_WIDTH,
          strokeDasharray: PLAN_DASH,
        }),
        whenSelected(
          dot(all, { x: "day", y: "total", key: "key", r: 4.5, fill: money.ink }),
          selection,
        ),
        ...(today && today !== chosen
          ? [decorative(dot([today], { x: "day", y: "total", r: 3.5, fill: money.ink }))]
          : []),
      ],
      scales: {
        x: {
          scale: scaleLinear().domain([1, daysInMonth]),
          axis: {
            line: false,
            ticks: {
              size: 0,
              values: ticks,
              format: (value: number) =>
                value === today?.day ? m.overview_today() : String(value),
            },
            tickLabels: {
              ...tickLabels,
              // the selected day's tick in bold; it and today are kept when they crowd a regular one
              fontWeight: ({ value }) => (value === chosen?.day ? 700 : 400),
              // "Today" in the month's last days ends at its tick instead of running off the plot
              anchor: ({ value }) =>
                value === today?.day && value > daysInMonth - 3 ? "end" : undefined,
              thin: marked.length > 0 ? { keep: marked } : true,
            },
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
      focusRing: { ...focusRing, stroke: money.ink },
      selection,
      tooltip: {
        use: tooltip,
        portal,
        anchor: { x: "value", y: "plot-top" },
        placement: ["bottom-right", "bottom-left"],
        offset: 16,
      },
    });
  }, [current, planned, previous, daysInMonth, locale, day, onDayChange]);

  const focusSelected = () => {
    const point = pinPoint.current;
    if (day && point && focused.current?.key !== day)
      interaction.current?.setControlledFocus(point);
  };

  // With a day selected, the arrow keys move the selection: the chart moves its focus first, then
  // the day follows to where the focus landed.
  const follow = () => {
    if (day && focused.current) select(focused.current.key);
  };
  const moves = { target: frame, enabled: day !== undefined, preventDefault: false } as const;
  useHotkey("ArrowLeft", follow, moves);
  useHotkey("ArrowRight", follow, moves);
  useHotkey("Home", follow, moves);
  useHotkey("End", follow, moves);
  useHotkey("Escape", () => select(undefined), { target: frame, enabled: day !== undefined });

  return (
    <ChartFrame
      ref={frame}
      // Keyboard focus arriving with a day selected starts on that day, not on the 1st, and an
      // arrow key moves on from the selected day even after a click or a pointer left the chart.
      onFocus={() => {
        if (document.documentElement.dataset.focus !== "pointer") focusSelected();
      }}
      onKeyDownCapture={(event) => {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) focusSelected();
      }}
    >
      <Chart
        definition={definition}
        height={220}
        initialWidth={900}
        ariaLabel={m.overview_spending_label({ month: monthName, previous: previousName })}
        onFocusChange={(point) => {
          focused.current = point?.datum ?? null;
        }}
        onRender={({ scene, interaction: controller }) => {
          interaction.current = controller;
          const point = scene.points.find((p) => p.datum.key === day) ?? null;
          pinPoint.current = point;
          const next = point ? { x: point.x, top: scene.chart.y, width: scene.width } : null;
          setPin((prev) =>
            prev?.x === next?.x && prev?.top === next?.top && prev?.width === next?.width
              ? prev
              : next,
          );
        }}
        renderTooltipBody={({ points }) => {
          const p = points[0]?.datum;
          if (!p || !("current" in p)) return null;
          if (!p.current) {
            if (!p.planned) return null;
            return (
              <ChartTooltip>
                <ChartTooltipTitle>
                  {formatDay(p.date, locale)} · {m.overview_planned()}
                </ChartTooltipTitle>
                <ChartTooltipRow>
                  <ChartTooltipLabel>{m.overview_spent_that_day()}</ChartTooltipLabel>
                  <Amount value={p.planned.expenses} currency={currency} size="label" />
                </ChartTooltipRow>
                <ChartTooltipRow total>
                  <ChartSwatch color={money.ink} shape="dashed" />
                  <ChartTooltipLabel>{m.overview_planned_spending()}</ChartTooltipLabel>
                  <Amount value={p.planned.total} currency={currency} size="label" />
                </ChartTooltipRow>
                <ChartTooltipRow>
                  <ChartSwatch color={money.income} shape="block" />
                  <ChartTooltipLabel>{m.overview_planned_income()}</ChartTooltipLabel>
                  <Amount value={p.planned.income} currency={currency} size="label" />
                </ChartTooltipRow>
                <ChartTooltipRow>
                  <ChartSwatch color={money.savings} shape="block" />
                  {/* a plan that pays loans from deposits takes more out than it puts in: say so instead of a negative "saved" */}
                  {p.planned.saved.units < 0 ? (
                    <>
                      <ChartTooltipLabel>{m.overview_planned_taken()}</ChartTooltipLabel>
                      <Amount value={negate(p.planned.saved)} currency={currency} size="label" />
                    </>
                  ) : (
                    <>
                      <ChartTooltipLabel>{m.overview_planned_saved()}</ChartTooltipLabel>
                      <Amount value={p.planned.saved} currency={currency} size="label" />
                    </>
                  )}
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
          }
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
      {pinned && pin && (
        <SpendingPin
          x={pin.x}
          top={pin.top}
          side={pin.x > pin.width - 240 ? "start" : "end"}
          onClear={() => {
            select(undefined);
            // the button goes with the selection: focus stays in the chart, not on the page
            frame.current?.querySelector<SVGElement>("svg[tabindex]")?.focus();
          }}
        >
          {formatShortDate(pinned.date, locale)} ·{" "}
          <Amount value={pinned.amount} currency={currency} size="label" /> {pinned.label}
        </SpendingPin>
      )}
    </ChartFrame>
  );
}

/** The selected day's read-out, pinned beside its rule at the top of the plot. */
function SpendingPin({
  x,
  top,
  side,
  onClear,
  children,
}: {
  x: number;
  top: number;
  /** Which side of the rule it sits on: after it, or before it near the plot's end. */
  side: "start" | "end";
  onClear: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="absolute flex items-center gap-1 rounded-full bg-surface-raised py-0.5 pr-0.5 pl-3 whitespace-nowrap text-foreground data-[side=start]:-translate-x-full"
      data-side={side}
      // a value measured from the chart at runtime
      style={{ left: side === "end" ? x + 8 : x - 8, top }}
    >
      <span>{children}</span>
      <Button variant="quiet" size="icon-xs" aria-label={m.overview_clear_day()} onClick={onClear}>
        <XIcon />
      </Button>
    </div>
  );
}
