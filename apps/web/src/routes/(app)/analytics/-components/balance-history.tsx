import { areaY, crosshair, defineChart, lineY } from "@tanstack/charts";
import { createChartCursor, cursorHost } from "@tanstack/charts/cursor";
import { decorative } from "@tanstack/charts/mark/decorative";
import { Chart } from "@tanstack/charts/react";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scaleUtc } from "@tanstack/charts/scales/time";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo, useSyncExternalStore } from "react";

import {
  AREA_OPACITY,
  chartTheme,
  crosshairRule,
  focusRing,
  money,
} from "#/components/charts/chart-theme.ts";
import { ChartFrame } from "#/components/charts/chart-frame.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { fromUnits, type CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { BalanceHistoryRows, BalanceRow } from "../-lib/trends.ts";

// Balance history (DESIGN.md, Analytics): one overall row for cards and accounts, then a row per
// account, one overall row for savings, then a row per savings account (and loans last). One
// crosshair is shared by every row: hovering or arrowing through any of them moves it in all, and
// every row reads out its balance on that day (the last day when nothing is hovered). The rows share
// the controller by date, not by pixels, so each keeps its own scale.

const chartDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

type Cursor = ReturnType<typeof createChartCursor<Date, number>>;

export function BalanceHistory({
  history,
  ledger,
  currency,
  hidden,
}: {
  history: BalanceHistoryRows;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const cursor = useMemo(() => createChartCursor<Date, number>(), []);
  const state = useSyncExternalStore(cursor.subscribe, cursor.getState, () => null);
  const hovered =
    state?.anchor === "value" && state.value.x instanceof Date
      ? state.value.x.toISOString().slice(0, 10)
      : null;
  const index = hovered === null ? history.dates.length - 1 : history.dates.indexOf(hovered);
  const day = history.dates[index] ?? history.dates.at(-1) ?? "";
  const order = [
    ...history.rows.filter((r) => r.group === "accounts"),
    ...history.rows.filter((r) => r.group === "savings"),
    ...history.rows.filter((r) => r.group === "loans"),
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.analytics_balance_history()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <div
          className="type-label font-normal text-muted-foreground tabular-nums"
          aria-live="polite"
        >
          {m.analytics_reading({ date: formatDate(day, locale) })}
        </div>
        {order.map((row) => (
          <HistoryRow
            key={row.key}
            row={row}
            dates={history.dates}
            index={index}
            cursor={cursor}
            label={
              row.kind === "group"
                ? row.group === "savings"
                  ? m.analytics_all_savings()
                  : m.analytics_all_accounts()
                : (row.account?.title ?? "")
            }
            currency={row.native ? ledger.currencyOf(row.native[0]?.instrument ?? 0) : currency}
            displayCurrency={currency}
            hidden={hidden && row.group === "savings"}
          />
        ))}
      </CardContent>
    </Card>
  );
}

function HistoryRow({
  row,
  dates,
  index,
  cursor,
  label,
  currency,
  displayCurrency,
  hidden,
}: {
  row: BalanceRow;
  dates: readonly string[];
  index: number;
  cursor: Cursor;
  label: string;
  currency: CurrencyInfo;
  displayCurrency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const overall = row.kind === "group";
  const color = row.group === "savings" ? money.savings : money.ink;
  const definition = useMemo(() => {
    const points = row.values.map((v, i) => ({
      key: dates[i] ?? "",
      date: chartDate(dates[i] ?? ""),
      value: fromUnits(v.units),
    }));
    return defineChart({
      marks: [
        crosshair({ x: crosshairRule, y: false }),
        decorative(
          areaY(points, {
            x: "date",
            y: "value",
            fill: color,
            fillOpacity: overall ? AREA_OPACITY : 0.08,
          }),
        ),
        lineY(points, {
          x: "date",
          y: "value",
          key: "key",
          stroke: color,
          strokeWidth: overall ? 2 : 1.5,
        }),
      ],
      scales: {
        x: { scale: scaleUtc, axis: false },
        y: { scale: scaleLinear, axis: false },
      },
      margin: { top: 4, bottom: 0, left: 0, right: 0 },
      theme: chartTheme,
      focus: "nearest-x",
      maxFocusDistance: Number.POSITIVE_INFINITY,
      focusRing: { ...focusRing, radius: 3, stroke: color },
      cursor: { use: cursorHost, controller: cursor, mode: "focus", match: "x" },
    });
  }, [row, dates, color, overall, cursor]);

  // a row in its own currency reads out natively; an overall row mixes currencies, so in the display one
  const native = row.native?.[index];
  const value = native ?? row.values[index];
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,13rem)_minmax(0,1fr)] items-center gap-4 max-sm:grid-cols-1 max-sm:gap-1",
        overall && "mt-3 first:mt-0",
      )}
    >
      <div className="flex min-w-0 flex-col">
        <span
          className={cn(
            "truncate",
            overall ? "type-body" : "type-label font-normal text-muted-foreground",
          )}
        >
          {label}
        </span>
        {value && (
          <Amount
            value={value}
            currency={native ? currency : displayCurrency}
            tone={value.units < 0 ? "negative" : "plain"}
            size={overall ? "title" : "body"}
            hidden={hidden}
          />
        )}
      </div>
      <ChartFrame className="rounded-xl bg-muted/40">
        <Chart
          definition={definition}
          height={overall ? 64 : 44}
          initialWidth={720}
          ariaLabel={m.analytics_history_row({
            name: label,
            from: formatDate(dates[0] ?? "", locale),
            to: formatDate(dates.at(-1) ?? "", locale),
          })}
        />
      </ChartFrame>
    </div>
  );
}
