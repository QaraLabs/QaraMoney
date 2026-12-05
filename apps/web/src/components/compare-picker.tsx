import { CaretDownIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import { COMPARE_BASES, type CompareBase, type Comparison } from "#/lib/compare.ts";
import {
  formatComparedMonth,
  formatDayRange,
  formatMonth,
  formatMonthInText,
  formatMonthRange,
} from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo, Money } from "#/lib/money.ts";
import { shiftMonth, type Month } from "#/lib/month.ts";
import { shiftDate } from "#/lib/rates.ts";
import { m } from "#/shared/i18n/messages.js";

// What the month is compared with (DESIGN.md, Compare with): one picker in the page header, before
// the month picker, on Overview and Breakdown. Every comparison on the page follows it: the stats'
// changes, the spending chart's dashed line, Breakdown's total and What changed. The trigger names
// the base as the captions do ("vs 1–5 Nov"); each option says which days it reads and what they
// add up to, so the choice is made knowing what it compares with.
//
//   <ComparePicker month={month} base={base} comparisons={…} valueOf={…} currency={…}
//     onBaseChange={(base) => navigate({ search: … })} />

const titles: Record<CompareBase, () => string> = {
  previous: m.compare_previous,
  year: m.compare_year,
  typical: m.compare_typical,
};

/** The month a single-month base stands for, whether or not the ledger reaches back to it. */
const nominal = (month: Month, base: Exclude<CompareBase, "typical">) =>
  shiftMonth(month, base === "previous" ? -1 : -12);

/** The days a running comparison reads of its one month: "1–5 Nov". */
const days = (c: Comparison, locale: string) => {
  const range = c.ranges[0];
  return range && formatDayRange(range.from, shiftDate(range.to, -1), locale);
};

const typicalMonths = (c: Comparison, locale: string) => {
  const first = c.months[0];
  const last = c.months.at(-1);
  return first && last ? formatMonthRange(first, last, locale) : undefined;
};

/**
 * The base after "vs" ("−12% vs …"), in the form the language needs there: "November", "ноября",
 * "November 2025", "1–5 Nov" while the month runs, "a typical month".
 */
export function comparedName(month: Month, c: Comparison, locale: string): string {
  if (c.base === "typical") return m.compare_typical_vs();
  if (c.days !== undefined) {
    const running = days(c, locale);
    if (running) return running;
  }
  const base = nominal(month, c.base);
  const name = formatComparedMonth(base, locale);
  return c.base === "year" ? `${name} ${base.slice(0, 4)}` : name;
}

/** The base inside a sentence ("421 300 ₸ in November 2026", "… on average in Sep–Nov"). */
export function comparedPhrase(c: Comparison, locale: string): string | undefined {
  const first = c.months[0];
  if (!first) return undefined;
  if (c.base === "typical")
    return m.analytics_on_average({ months: typicalMonths(c, locale) ?? "" });
  return m.analytics_in_month({
    month: (c.days !== undefined && days(c, locale)) || formatMonthInText(first, locale),
  });
}

/** The base as a line's name on a chart: "November 2026", "1–5 Dec 2025", "Typical month". */
export function comparedLabel(c: Comparison, locale: string): string | undefined {
  const first = c.months[0];
  if (!first) return undefined;
  if (c.base === "typical") return m.compare_typical();
  return (c.days !== undefined && days(c, locale)) || formatMonth(first, locale);
}

/** What an option reads: its days, or the months a typical month averages. */
function detail(c: Comparison, locale: string): string {
  const first = c.months[0];
  if (!first) return m.compare_nothing_earlier();
  if (c.base === "typical") {
    const months = typicalMonths(c, locale) ?? "";
    return c.days === undefined
      ? m.compare_typical_detail({ months })
      : m.compare_typical_detail_days({ months });
  }
  return (c.days !== undefined && days(c, locale)) || formatMonth(first, locale);
}

export function ComparePicker({
  month,
  base,
  comparisons,
  valueOf,
  currency,
  onBaseChange,
  className,
}: {
  month: Month;
  base: CompareBase;
  /** What the month is compared with under each base. */
  comparisons: Record<CompareBase, Comparison>;
  /** What the page's headline figure comes to under a base; undefined while it loads. */
  valueOf: (c: Comparison) => Money | undefined;
  currency: CurrencyInfo;
  onBaseChange: (base: CompareBase) => void;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" className={className} />}
        aria-label={`${m.compare_label()}: ${titles[base]()}`}
      >
        <span className="text-muted-foreground">{m.compare_vs()}</span>
        <span className="truncate">{comparedName(month, comparisons[base], locale)}</span>
        <CaretDownIcon data-icon="inline-end" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuRadioGroup
          value={base}
          onValueChange={(next: string) => {
            const picked = COMPARE_BASES.find((b) => b === next);
            if (picked) onBaseChange(picked);
          }}
        >
          <DropdownMenuLabel>{m.compare_label()}</DropdownMenuLabel>
          {COMPARE_BASES.map((value) => {
            const c = comparisons[value];
            const total = c.months.length > 0 ? valueOf(c) : undefined;
            return (
              <DropdownMenuRadioItem key={value} value={value} closeOnClick>
                <span className="flex min-w-0 flex-col gap-0.5">
                  <span>{titles[value]()}</span>
                  <span className="text-xs text-muted-foreground">
                    {detail(c, locale)}
                    {total && (
                      <>
                        {" · "}
                        <Amount value={total} currency={currency} tone="muted" size="label" />
                      </>
                    )}
                  </span>
                </span>
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <p className="px-3 py-2 text-xs text-muted-foreground">{m.compare_note()}</p>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
