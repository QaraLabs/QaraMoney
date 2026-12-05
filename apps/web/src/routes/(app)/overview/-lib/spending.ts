import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { flowOf, movementOf } from "#/lib/ledger.ts";
import { negate, sumMoney, transactionLegs, type Money } from "#/lib/money.ts";
import { monthRange, type Month } from "#/lib/month.ts";
import { convertAt, eachDay, shiftDate } from "#/lib/rates.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";

// The days ahead of the Overview's spending line (DESIGN.md, Overview), by ZenMoney's planned
// operations. What has happened is `flowByDay` (`#/lib/breakdown.ts`).

export interface PlannedDay {
  readonly day: number;
  readonly date: string;
  /** Expenses planned on this day. */
  readonly expenses: Money;
  /** Spent through `from`, plus every expense planned from `from` through this day: where the line is headed. */
  readonly total: Money;
  /** Income planned from `from` through this day. */
  readonly income: Money;
  /** Net planned into savings from `from` through this day; negative when the plan takes more out. */
  readonly saved: Money;
}

/**
 * The rest of `month` by ZenMoney's planned operations: every day from `from` (today, inclusive: a plan for today
 * that has not happened yet is still ahead) to the month's end, on top of `spent`, what was spent through `from`.
 * Only markers still `planned` count; a processed one is already a transaction. Empty for a month that has ended.
 * As everywhere, transfers are not spending, and savings moves count only as saved.
 */
export function plannedByDay(
  markers: readonly ReminderMarker[],
  month: Month,
  ctx: AnalyticsContext,
  from: string,
  spent: Money,
): PlannedDay[] {
  const range = monthRange(month, ctx.monthStartDay);
  const first = from > range.from ? from : range.from;
  const last = shiftDate(range.to, -1);
  if (first > last) return [];
  const base = ctx.rates.base;
  const zero: Money = { units: 0, instrument: base };
  const byDate = new Map<string, { expenses: Money[]; income: Money[]; saved: Money[] }>();
  for (const marker of markers) {
    if (marker.state !== "planned" || marker.date < first || marker.date > last) continue;
    const day = byDate.get(marker.date) ?? { expenses: [], income: [], saved: [] };
    byDate.set(marker.date, day);
    const convert = (amount: Money) => convertAt(amount, marker.date, ctx.rates).money;
    const flow = flowOf(marker, ctx.accountsById, ctx.tagsById);
    if (flow !== null) {
      day[flow.side === "expense" ? "expenses" : "income"].push(convert(flow.amount));
      continue;
    }
    const movement = movementOf(marker, ctx.accountsById);
    const legs = transactionLegs(marker);
    if (movement === "to-savings") day.saved.push(convert(legs.income));
    if (movement === "from-savings") day.saved.push(convert(negate(legs.outcome)));
  }
  let total = spent;
  let income = zero;
  let saved = zero;
  // days count from the month's first day, as `flowByDay` counts them
  const offset = eachDay(range.from, first).length;
  return eachDay(first, last).map((date, i) => {
    const planned = byDate.get(date);
    const expenses = sumMoney(base, planned?.expenses ?? []);
    total = sumMoney(base, [total, expenses]);
    income = sumMoney(base, [income, ...(planned?.income ?? [])]);
    saved = sumMoney(base, [saved, ...(planned?.saved ?? [])]);
    return { day: offset + i, date, expenses, total, income, saved };
  });
}
