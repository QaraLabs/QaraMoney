import { barY, defineChart, ruleY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react/tooltip";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { tooltip } from "@tanstack/charts/tooltip";
import { portal } from "@tanstack/charts/tooltip/portal";
import { waterfall } from "@tanstack/charts/transform/waterfall";
import { useSelector } from "@tanstack/react-store";
import { useMemo, type ReactNode } from "react";

import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import { chartTheme, grid, plotMargin, tickLabels } from "#/components/charts/chart-theme.ts";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipNote,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount, type AmountProps } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { formatDate, formatShortDate } from "#/lib/format-date.ts";
import { formatCompact } from "#/lib/format-number.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, type CurrencyInfo, type Money } from "#/lib/money.ts";
import type { RateNote } from "#/lib/rates.ts";
import { m } from "#/shared/i18n/messages.js";

// A waterfall from the opening to the closing balance through what moved it, and the same steps
// as a list with exact figures (DESIGN.md, Savings 3 and Overview). With `onOpen`, each step is a
// button that opens the transactions behind it, and the bars do the same on click or Enter. A step
// that is zero and has nothing behind it is left out, so the list stays short and still adds up.

export interface WaterfallStep<K extends string> {
  readonly kind: K;
  /** Signed effect on the balance. */
  readonly value: Money;
  readonly transactionIds: readonly string[];
  readonly rates: RateNote;
}

interface Balance {
  readonly value: Money;
  readonly date: string;
  readonly rates: RateNote;
}

export interface WaterfallData<K extends string> {
  readonly opening: Balance;
  readonly closing: Balance;
  /** opening + Σ value = closing. */
  readonly buckets: readonly WaterfallStep<K>[];
}

type Tone = NonNullable<AmountProps["tone"]>;

/** How a waterfall names and paints its steps. */
export interface WaterfallSteps<K extends string> {
  /** The step's name in the list and the tooltip. */
  readonly label: (kind: K) => string;
  /** The short name under its bar. */
  readonly barLabel: (kind: K) => string;
  readonly color: (kind: K) => string;
  readonly tone: (kind: K, value: Money) => Tone;
}

/** The balances' paint: neutral. */
export const BALANCE_COLOR = "var(--chart-3)";

interface Bar<K extends string> {
  readonly step: "opening" | "closing" | K;
  readonly label: string;
  readonly value: Money;
  readonly start: number;
  readonly end: number;
  readonly count: number;
  readonly rates: RateNote;
}

export function WaterfallCard<K extends string>({
  data,
  steps,
  title,
  action,
  currency,
  hidden,
  onOpen,
}: {
  data: WaterfallData<K>;
  steps: WaterfallSteps<K>;
  title: ReactNode;
  /** Before the dates, at the end of the title row. */
  action?: ReactNode;
  currency: CurrencyInfo;
  hidden: boolean;
  onOpen?: (kind: K) => void;
}) {
  const locale = useSelector(localeAtom);
  const buckets = data.buckets.filter((b) => b.value.units !== 0 || b.transactionIds.length > 0);
  const isBalance = (step: Bar<K>["step"]): step is "opening" | "closing" =>
    step === "opening" || step === "closing";
  const barLabel = (step: Bar<K>["step"]) =>
    step === "opening"
      ? m.savings_bar_opening()
      : step === "closing"
        ? m.savings_bar_closing()
        : steps.barLabel(step);
  const color = (step: Bar<K>["step"]) => (isBalance(step) ? BALANCE_COLOR : steps.color(step));

  const bars = useMemo((): Bar<K>[] => {
    const rows = [
      {
        step: "opening" as Bar<K>["step"],
        money: data.opening.value,
        count: 0,
        rates: data.opening.rates,
      },
      ...buckets.map((b) => ({
        step: b.kind as Bar<K>["step"],
        money: b.value,
        count: b.transactionIds.length,
        rates: b.rates,
      })),
    ];
    // the library lays the steps end to end and closes them with the total
    return waterfall(
      rows.map((s) => ({ ...s, amount: fromUnits(s.money.units) })),
      { value: "amount", total: true },
    ).map((row) =>
      row.kind === "total"
        ? {
            step: "closing",
            label: barLabel("closing"),
            value: data.closing.value,
            start: 0,
            end: row.end,
            count: 0,
            rates: data.closing.rates,
          }
        : {
            step: row.step,
            label: barLabel(row.step),
            value: row.money,
            start: row.start,
            end: row.end,
            count: row.count,
            rates: row.rates,
          },
    );
  }, [data, buckets, steps]);

  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          barY(bars, {
            x: "label",
            y1: "start",
            y2: "end",
            key: (bar) => bar.step,
            fill: (bar) => color(bar.step),
            radius: 4,
            states: [{ when: { focus: "unmatched" }, style: { opacity: 0.55 } }],
          }),
          ruleY([0], { stroke: "var(--outline)" }),
        ],
        scales: {
          x: {
            scale: () => scaleBand<string>().padding(0.28),
            axis: { line: false, ticks: { size: 0 }, tickLabels },
          },
          y: {
            scale: scaleLinear,
            nice: true,
            grid,
            axis: {
              line: false,
              ticks: {
                size: 0,
                count: 4,
                format: (value: number) => (hidden ? "•••" : formatCompact(value, locale)),
              },
              tickLabels,
            },
          },
        },
        margin: plotMargin,
        theme: chartTheme,
        focusRing: false,
        tooltip: { use: tooltip, portal, anchor: "point", placement: ["top", "bottom"] },
      }),
    [bars, hidden, locale, steps],
  );

  const range = `${formatDate(data.opening.date, locale)} – ${formatDate(data.closing.date, locale)}`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardAction className="flex items-center gap-3 type-label font-normal text-muted-foreground">
          {action}
          <span>{range}</span>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ChartFrame>
          <Chart
            definition={definition}
            height={220}
            initialWidth={560}
            ariaLabel={m.savings_waterfall_label({ range })}
            onSelect={(point) => {
              const step = point?.datum.step;
              if (onOpen && step !== undefined && !isBalance(step)) onOpen(step);
            }}
            renderTooltipBody={({ points }) => {
              const bar = points[0]?.datum;
              if (!bar) return null;
              return (
                <ChartTooltip>
                  <ChartTooltipTitle>
                    {bar.step === "opening" || bar.step === "closing"
                      ? formatDate(
                          bar.step === "opening" ? data.opening.date : data.closing.date,
                          locale,
                        )
                      : steps.label(bar.step)}
                  </ChartTooltipTitle>
                  <ChartTooltipRow>
                    <ChartSwatch color={color(bar.step)} shape="block" />
                    <ChartTooltipLabel>{bar.label}</ChartTooltipLabel>
                    <Amount
                      value={bar.value}
                      currency={currency}
                      size="label"
                      tone={
                        bar.step === "opening" || bar.step === "closing"
                          ? "plain"
                          : steps.tone(bar.step, bar.value)
                      }
                      signed={!isBalance(bar.step)}
                      hidden={hidden}
                    />
                  </ChartTooltipRow>
                  {bar.count > 0 && (
                    <ChartTooltipNote>
                      {m.savings_transactions_count({ count: bar.count })}
                    </ChartTooltipNote>
                  )}
                </ChartTooltip>
              );
            }}
          />
        </ChartFrame>
        <div className="-mx-3 flex flex-col">
          <StepRow
            label={m.savings_opening({ date: formatShortDate(data.opening.date, locale) })}
            value={data.opening.value}
            rates={data.opening.rates}
            currency={currency}
            hidden={hidden}
            strong
          />
          {buckets.map((b) => (
            <StepRow
              key={b.kind}
              label={steps.label(b.kind)}
              color={steps.color(b.kind)}
              detail={
                b.transactionIds.length > 0
                  ? m.savings_transactions_count({ count: b.transactionIds.length })
                  : undefined
              }
              value={b.value}
              rates={b.rates}
              tone={steps.tone(b.kind, b.value)}
              currency={currency}
              hidden={hidden}
              onClick={onOpen && (() => onOpen(b.kind))}
            />
          ))}
          <StepRow
            label={m.savings_closing({ date: formatShortDate(data.closing.date, locale) })}
            value={data.closing.value}
            rates={data.closing.rates}
            currency={currency}
            hidden={hidden}
            strong
          />
        </div>
      </CardContent>
    </Card>
  );
}

function StepRow({
  label,
  detail,
  color,
  value,
  rates,
  tone = "plain",
  currency,
  hidden,
  strong = false,
  onClick,
}: {
  label: string;
  detail?: string;
  color?: string;
  value: Money;
  rates: RateNote;
  tone?: Tone;
  currency: CurrencyInfo;
  hidden: boolean;
  strong?: boolean;
  onClick?: () => void;
}) {
  return (
    <Row
      density="compact"
      render={onClick ? <button type="button" onClick={onClick} /> : undefined}
      className={strong ? "font-semibold" : undefined}
    >
      {color && <ChartSwatch color={color} shape="block" />}
      <RowContent>
        <RowTitle className={strong ? "font-semibold" : undefined}>{label}</RowTitle>
        {detail && <RowDescription>{detail}</RowDescription>}
      </RowContent>
      <RowTrailing>
        <ValuedAmount
          value={value}
          rates={rates}
          currency={currency}
          tone={tone}
          hidden={hidden}
          signed={!strong}
          className={strong ? "font-semibold" : undefined}
        />
      </RowTrailing>
    </Row>
  );
}
