import {
  flowByDay,
  type AnalyticsContext,
  type BreakdownKind,
  type MonthBreakdown,
} from "#/lib/breakdown.ts";
import { categoryOf, flowOf } from "#/lib/ledger.ts";
import {
  convert,
  fromUnits,
  money,
  shareOf,
  sumMoney,
  type InstrumentId,
  type Money,
  type Rate,
  type Units,
} from "#/lib/money.ts";
import { monthRange, type Month } from "#/lib/month.ts";
import { eachDay, shiftDate } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { buildBudget, type Budget } from "#/shared/api/zenmoney/budgets.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// A month's budget by category (DESIGN.md, Plans): what each category may take (or bring), against
// what it did. ZenMoney keeps one budget row per category and month, in the main currency. A
// locked side is the plan as typed; an unlocked one is its amount plus the month's planned
// operations in that category, so a category paid by a plan (rent) needs no number of its own.
//
// A top-level category's plan is its own row plus its subcategories' rows, and its actual is
// everything under it, as Breakdown counts it (refunds netted, transfers never counted).

export interface BudgetLine {
  readonly tag: Tag;
  readonly plan: Money;
  readonly actual: Money;
  /** The plan was typed; false when it comes from planned operations (or there is none). */
  readonly locked: boolean;
  /** The row as stored, to keep its other side on save; undefined when there is none. */
  readonly row: Budget | undefined;
}

export interface BudgetGroup extends BudgetLine {
  /** The subcategories, then the category itself (`tag`, what was recorded on it directly) when it has any. */
  readonly lines: readonly BudgetLine[];
}

export interface BudgetView {
  readonly groups: readonly BudgetGroup[];
  readonly plan: Money;
  /** The month's whole side, uncategorised included. */
  readonly actual: Money;
}

export function budgetView(input: {
  readonly month: Month;
  /** The day the user's months start on (`user.monthStartDay`). */
  readonly monthStartDay: number;
  readonly kind: BreakdownKind;
  readonly currency: InstrumentId;
  readonly rates: ReadonlyMap<InstrumentId, Rate>;
  readonly tags: readonly Tag[];
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly accountsById: ReadonlyMap<string, Account>;
  readonly budgets: readonly Budget[];
  readonly markers: readonly ReminderMarker[];
  /** The month's breakdown by category on the same side, in `currency`. */
  readonly breakdown: Pick<MonthBreakdown, "groups" | "total">;
}): BudgetView {
  const { kind, currency } = input;
  const zero = money(0, currency);
  const rows = new Map(input.budgets.map((b) => [b.tag, b]));

  // the month's planned operations by category, in the main currency at today's rate
  const { from, to } = monthRange(input.month, input.monthStartDay);
  const planned = new Map<string, Money[]>();
  for (const mk of input.markers) {
    if (mk.state === "deleted" || mk.date < from || mk.date >= to) continue;
    const flow = flowOf(mk, input.accountsById, input.tagsById);
    const tag = categoryOf(mk, input.tagsById);
    if (flow?.side !== kind || !tag) continue;
    planned.set(tag.id, [
      ...(planned.get(tag.id) ?? []),
      convert(flow.amount, currency, input.rates).money,
    ]);
  }

  const groupsByKey = new Map(input.breakdown.groups.map((g) => [g.key, g]));
  // a category of the other side shows only when it has a plan on this one
  const hasPlan = (row: Budget | undefined) =>
    row !== undefined && (kind === "expense" ? row.outcome > 0 : row.income > 0);
  const shown = (t: Tag) =>
    (kind === "expense" ? t.showOutcome : t.showIncome) ||
    hasPlan(rows.get(t.id)) ||
    planned.has(t.id);

  const line = (tag: Tag, actual: Money): BudgetLine => {
    const row = rows.get(tag.id);
    const locked = row !== undefined && (kind === "expense" ? row.outcomeLock : row.incomeLock);
    const own = row === undefined ? 0 : kind === "expense" ? row.outcome : row.income;
    const plan = locked
      ? money(own, currency)
      : sumMoney(currency, [money(own, currency), ...(planned.get(tag.id) ?? [])]);
    return { tag, plan, actual, locked, row };
  };

  const groups = input.tags
    .filter((t) => t.parent === null && (!t.archive || groupsByKey.has(t.id)) && shown(t))
    .map((top): BudgetGroup => {
      const recorded = groupsByKey.get(top.id);
      const actualOf = (id: string) =>
        recorded?.children.find((c) => c.key === id)?.total ??
        (id === top.id && recorded && recorded.children.length === 0 ? recorded.total : zero);
      const children = input.tags.filter(
        (t) => t.parent === top.id && (!t.archive || actualOf(t.id).units !== 0) && shown(t),
      );
      const self = line(top, actualOf(top.id));
      const lines =
        children.length === 0 ? [] : [...children.map((c) => line(c, actualOf(c.id))), self];
      return {
        ...self,
        plan:
          lines.length === 0
            ? self.plan
            : sumMoney(
                currency,
                lines.map((l) => l.plan),
              ),
        actual: recorded?.total ?? zero,
        lines,
      };
    })
    // what has a plan or a figure first, largest plan, then largest actual, then by name
    .sort(
      (a, b) =>
        b.plan.units - a.plan.units ||
        b.actual.units - a.actual.units ||
        a.tag.title.localeCompare(b.tag.title),
    );

  return {
    groups,
    plan: sumMoney(
      currency,
      groups.map((g) => g.plan),
    ),
    actual: input.breakdown.total,
  };
}

/**
 * The row to save when a category's plan is typed: the stored row with this side set and locked, the
 * other side kept. An empty plan unlocks the side at 0, which ZenMoney reads as "the planned operations".
 */
export function budgetRow(
  input: {
    readonly month: Month;
    readonly tag: string;
    readonly kind: BreakdownKind;
    /** In the main currency's units; null to clear the plan. */
    readonly amount: Units | null;
  },
  row: Budget | undefined,
  user: number,
): Budget {
  const base = row ?? buildBudget({ month: input.month, tag: input.tag }, { user });
  const value = fromUnits(input.amount ?? 0);
  const locked = input.amount !== null;
  return input.kind === "expense"
    ? { ...base, outcome: value, outcomeLock: locked }
    : { ...base, income: value, incomeLock: locked };
}

/**
 * A plan copied to another month: `target`'s row (or a new one) with this side as `source` has it, the
 * amount and whether it is locked, and the other side kept. No source row copies "no plan".
 */
export function copiedRow(
  input: { readonly month: Month; readonly tag: string; readonly kind: BreakdownKind },
  source: Budget | undefined,
  target: Budget | undefined,
  user: number,
): Budget {
  const base = target ?? buildBudget({ month: input.month, tag: input.tag }, { user });
  return input.kind === "expense"
    ? { ...base, outcome: source?.outcome ?? 0, outcomeLock: source?.outcomeLock ?? false }
    : { ...base, income: source?.income ?? 0, incomeLock: source?.incomeLock ?? false };
}

/** The share of the plan used, for the bar; null with no plan. */
export const usedShare = (line: Pick<BudgetLine, "plan" | "actual">): number | null =>
  line.plan.units <= 0 ? null : Math.max(0, line.actual.units) / line.plan.units;

export interface PaceDay {
  /** Day of the month, from 1 on the month's first day (`monthRange`). */
  readonly day: number;
  readonly date: string;
  /** The month's plan spread evenly over its days, from its first day through this one. */
  readonly plan: Money;
  /** Recorded from the month's first day through this day, as Breakdown counts it; undefined for a day after `today`. */
  readonly actual: Money | undefined;
}

/**
 * The month's actual against its plan as running totals, every day of `month`, in `ctx.rates.base`. The plan has
 * no dates of its own, so it runs as a straight line from nothing before the month to `plan` on its last day.
 */
export function budgetPace(
  transactions: readonly Transaction[],
  month: Month,
  kind: BreakdownKind,
  ctx: AnalyticsContext,
  plan: Money,
  today: string,
): PaceDay[] {
  const { from, to } = monthRange(month, ctx.monthStartDay);
  const recorded = flowByDay(transactions, month, kind, ctx, today);
  const days = eachDay(from, shiftDate(to, -1));
  return days.map((date, i) => ({
    day: i + 1,
    date,
    plan: { units: shareOf(plan.units, i + 1, days.length), instrument: plan.instrument },
    actual: recorded[i]?.total,
  }));
}
