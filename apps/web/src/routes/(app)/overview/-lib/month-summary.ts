import {
  categoryOf,
  flowsOf,
  movementOf,
  oldestRateDate,
  topCategoryOf,
  type LedgerContext,
} from "#/lib/ledger.ts";
import {
  change,
  negate,
  ratio,
  sumMoney,
  totalConverted,
  transactionLegs,
  type ConvertedTotal,
  type Money,
} from "#/lib/money.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The Overview's numbers for one month (DESIGN.md, Overview): what came in, what went out, what was
// moved to savings and what is left, each against the month before, plus where the money came
// from and where it went. Everything is in the main currency through explicit conversions.

export interface Stat {
  readonly total: ConvertedTotal;
  /** Relative change against the month before; null when that month had nothing. */
  readonly change: number | null;
}

export interface MonthSummary {
  readonly income: Stat;
  readonly expenses: Stat;
  /** Net transfers into savings accounts. */
  readonly movedToSavings: Stat;
  /** Income minus expenses minus what was moved to savings. */
  readonly leftOver: Stat;
  /** Share of income moved to savings and left over; null without income. */
  readonly savedShare: number | null;
  readonly leftShare: number | null;
}

export function monthSummary(
  month: readonly Transaction[],
  previous: readonly Transaction[],
  context: LedgerContext,
): MonthSummary {
  const now = flowsOf(month, context);
  const before = flowsOf(previous, context);
  const left = (flows: typeof now): ConvertedTotal => ({
    money: sumMoney(context.currency, [
      flows.income.money,
      negate(flows.expenses.money),
      negate(flows.movedToSavings.money),
    ]),
    rateDate: oldestRateDate(flows.income, flows.expenses, flows.movedToSavings),
  });
  const stat = (current: ConvertedTotal, earlier: ConvertedTotal): Stat => ({
    total: current,
    change: change(current.money, earlier.money),
  });
  const leftNow = left(now);
  return {
    income: stat(now.income, before.income),
    expenses: stat(now.expenses, before.expenses),
    movedToSavings: stat(now.movedToSavings, before.movedToSavings),
    leftOver: stat(leftNow, left(before)),
    savedShare: ratio(now.movedToSavings.money, now.income.money),
    leftShare: ratio(leftNow.money, now.income.money),
  };
}

export interface BreakdownRow {
  /** The top-level category id, or null for transactions without one. */
  readonly tag: Tag | null;
  readonly total: Money;
  readonly share: number | null;
}

export interface Breakdown {
  readonly total: ConvertedTotal;
  readonly rows: readonly BreakdownRow[];
  /** What the rows after the first `limit` add up to, with their count; null when nothing is left out. */
  readonly rest: {
    readonly count: number;
    readonly total: Money;
    readonly share: number | null;
  } | null;
}

/** Income or expenses of a month by top-level category, largest first. */
export function breakdown(
  month: readonly Transaction[],
  kind: "income" | "expense",
  context: LedgerContext,
  tagsById: ReadonlyMap<string, Tag>,
  limit = 6,
): Breakdown {
  const byTag = new Map<string | null, { tag: Tag | null; legs: Money[] }>();
  for (const t of month) {
    if (t.deleted || movementOf(t, context.accountsById) !== kind) continue;
    const category = categoryOf(t, tagsById);
    const tag = category ? topCategoryOf(category, tagsById) : null;
    const key = tag?.id ?? null;
    const legs = transactionLegs(t);
    const entry = byTag.get(key) ?? { tag, legs: [] };
    entry.legs.push(kind === "income" ? legs.income : legs.outcome);
    byTag.set(key, entry);
  }
  const totals = [...byTag.values()].map(({ tag, legs }) => ({
    tag,
    converted: totalConverted(context.currency, legs, context.rates),
  }));
  const total: ConvertedTotal = {
    money: sumMoney(
      context.currency,
      totals.map((t) => t.converted.money),
    ),
    rateDate: oldestRateDate(...totals.map((t) => t.converted)),
  };
  const rows = totals
    .map(({ tag, converted }) => ({
      tag,
      total: converted.money,
      share: ratio(converted.money, total.money),
    }))
    .sort((a, b) => b.total.units - a.total.units);
  // one hidden row would take the place of its own "1 more" line, so show it instead
  if (rows.length <= limit + 1) return { total, rows, rest: null };
  const hidden = rows.slice(limit);
  const restTotal = sumMoney(
    context.currency,
    hidden.map((r) => r.total),
  );
  return {
    total,
    rows: rows.slice(0, limit),
    rest: { count: hidden.length, total: restTotal, share: ratio(restTotal, total.money) },
  };
}
