import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useCallback, useRef, useState } from "react";

import { Amount } from "#/components/money/amount.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { MonthBreakdown } from "#/lib/breakdown.ts";
import { formatChange, formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { m } from "#/shared/i18n/messages.js";

import { Bubbles } from "./bubbles.tsx";
import { Donut } from "./donut.tsx";
import { breakdownItems, type BreakdownItem, type FocusLink } from "./items.ts";
import { Tiles } from "./tiles.tsx";

// A month's breakdown as a chart and a ranked list side by side (DESIGN.md, Charts), never behind a
// toggle: on the Overview for income and expenses, in Analytics with a choice of chart. The two are
// linked: hovering a slice, tile or bubble highlights its row, and hovering or focusing a row
// highlights its mark. The donut's centre reads out the hovered line, or the total. The list gives
// every exact figure, so it is also the chart's text alternative. Side by side when the block is
// wide enough, the list under the chart when it is not.

export type BreakdownChart = "donut" | "tiles" | "bubbles";

export function BreakdownBlock({
  breakdown,
  ledger,
  title,
  detail,
  chart = "donut",
  replacement,
  donutSize = 240,
  showChange = false,
  className,
}: {
  breakdown: MonthBreakdown;
  ledger: Ledger;
  /** The centre's caption when nothing is hovered: "Expenses". */
  title: string;
  /** The line under the centre's total: the month. */
  detail?: string;
  chart?: BreakdownChart;
  /** A chart of another shape in the chart's place (Analytics' Trend), not linked to the list. */
  replacement?: React.ReactNode;
  donutSize?: number;
  /** Each row says how it changed against the month before. */
  showChange?: boolean;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const items = breakdownItems(breakdown, ledger);
  const currency = ledger.currencyOf(breakdown.total.instrument);
  const tone = breakdown.kind === "income" ? "income" : "plain";
  const [active, setActive] = useState<string | null>(null);
  const link = useRef<FocusLink["current"]>(null);
  const point = useCallback((group: string | null) => {
    setActive(group);
    link.current?.(group);
  }, []);
  const hovered = items.find((i) => i.group === active);
  const label = m.breakdown_chart_label({ title, month: detail ?? "" });

  const wide = chart !== "donut" || replacement !== undefined;
  return (
    <div className={cn("@container", className)}>
      <div
        className={cn(
          "grid items-center gap-6",
          wide ? "@3xl:grid-cols-[minmax(0,1fr)_20rem]" : "@[26rem]:grid-cols-[auto_minmax(0,1fr)]",
        )}
      >
        {replacement ??
          (chart === "tiles" ? (
            <Tiles
              items={items}
              label={label}
              currency={currency}
              tone={tone}
              onActiveChange={setActive}
              link={link}
            />
          ) : chart === "bubbles" ? (
            <Bubbles
              items={items}
              label={label}
              currency={currency}
              tone={tone}
              onActiveChange={setActive}
              link={link}
            />
          ) : (
            <div className="relative mx-auto" style={{ width: donutSize, height: donutSize }}>
              <Donut
                items={items}
                size={donutSize}
                label={label}
                onActiveChange={setActive}
                link={link}
              />
              {/* the readout in the hole: the hovered line, or the total */}
              <div
                aria-live="polite"
                className="pointer-events-none absolute inset-[22%] flex flex-col items-center justify-center gap-0.5 text-center"
              >
                <span className="max-w-full truncate type-label font-normal text-muted-foreground">
                  {hovered?.label ?? title}
                </span>
                <Amount
                  value={hovered?.total ?? breakdown.total}
                  currency={currency}
                  tone={tone}
                  size="title"
                />
                <span className="max-w-full truncate type-label font-normal text-muted-foreground">
                  {hovered
                    ? hovered.share === null
                      ? ""
                      : formatPercent(hovered.share, locale)
                    : (detail ?? "")}
                </span>
              </div>
            </div>
          ))}
        <RankedList
          items={items}
          active={active}
          onPoint={replacement ? undefined : point}
          tone={tone}
          ledger={ledger}
          showChange={showChange}
        />
      </div>
    </div>
  );
}

function RankedList({
  items,
  active,
  onPoint,
  tone,
  ledger,
  showChange,
}: {
  items: readonly BreakdownItem[];
  active: string | null;
  onPoint?: (group: string | null) => void;
  tone: "income" | "plain";
  ledger: Ledger;
  showChange: boolean;
}) {
  const locale = useSelector(localeAtom);
  if (items.length === 0)
    return <p className="py-2 text-muted-foreground">{m.overview_nothing()}</p>;
  return (
    <ol className="-mx-3 flex min-w-0 flex-col" onMouseLeave={() => onPoint?.(null)}>
      {items.map((item) => (
        <li
          key={item.key}
          // focusable, so a keyboard reader can light up a line in the chart as a pointer does
          tabIndex={onPoint ? 0 : undefined}
          data-active={active === item.group || undefined}
          onMouseEnter={() => onPoint?.(item.group)}
          onFocus={() => onPoint?.(item.group)}
          onBlur={() => onPoint?.(null)}
          className="flex h-11 items-center gap-3 rounded-xl px-3 type-body outline-none transition-colors duration-100 data-active:bg-accent"
        >
          <span
            aria-hidden
            className="size-2.5 shrink-0 rounded-full bg-(--dot)"
            style={{ "--dot": item.color } as React.CSSProperties}
          />
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
          {showChange && (
            <span className="w-12 shrink-0 text-right type-label font-normal text-muted-foreground tabular-nums max-sm:hidden">
              {item.change === null ? "" : formatChange(item.change, locale)}
            </span>
          )}
          <span className="w-10 shrink-0 text-right type-label font-normal text-muted-foreground tabular-nums">
            {item.share === null ? "" : formatPercent(item.share, locale)}
          </span>
          <Amount
            value={item.total}
            currency={ledger.currencyOf(item.total.instrument)}
            tone={tone}
            className="shrink-0 text-right"
          />
        </li>
      ))}
    </ol>
  );
}
