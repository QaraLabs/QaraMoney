import { z } from "zod/mini";

import { formatComparedMonth } from "#/lib/format-date.ts";
import { monthOf, monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import { shiftDate } from "#/lib/rates.ts";
import { m } from "#/shared/i18n/messages.js";

// What a month is compared with on Overview and Breakdown, as the `compare` search param spells
// it: the month before (the default), the same month a year earlier, the average of the three
// months before, or nothing.

export const COMPARE_BASES = ["previous", "year", "average", "none"] as const;
export type CompareBase = (typeof COMPARE_BASES)[number];

/** The `compare` search param; anything else reads as the default. */
export const compareSearch = z.catch(z.optional(z.enum(COMPARE_BASES)), undefined);

/** The months `month` is compared with, oldest first; their totals are averaged. */
export function baseMonths(month: Month, base: CompareBase): Month[] {
  switch (base) {
    case "previous":
      return [shiftMonth(month, -1)];
    case "year":
      return [shiftMonth(month, -12)];
    case "average":
      return [shiftMonth(month, -3), shiftMonth(month, -2), shiftMonth(month, -1)];
    case "none":
      return [];
  }
}

/**
 * The days of each base month to read, as `monthRange` gives them. While `month` is running (today
 * falls in it), each is cut to the same days, the 1st through today's day of the month, so half a
 * month is not set against a whole one.
 */
export function baseRanges(
  month: Month,
  base: CompareBase,
  today: string,
): { from: string; to: string }[] {
  const running = monthOf(today) === month;
  return baseMonths(month, base).map((b) => {
    const range = monthRange(b);
    if (!running) return range;
    const end = shiftDate(range.from, Number(today.slice(8)));
    return { from: range.from, to: end < range.to ? end : range.to };
  });
}

/**
 * The base as the end of "−12% vs …" names it: "March", "March 2025", "the 3-month average";
 * undefined for none.
 */
export function comparedName(month: Month, base: CompareBase, locale: string): string | undefined {
  switch (base) {
    case "previous":
      return formatComparedMonth(shiftMonth(month, -1), locale);
    case "year": {
      const earlier = shiftMonth(month, -12);
      return `${formatComparedMonth(earlier, locale)} ${earlier.slice(0, 4)}`;
    }
    case "average":
      return m.compare_average_vs();
    case "none":
      return undefined;
  }
}
