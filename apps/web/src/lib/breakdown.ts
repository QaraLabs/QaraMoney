import { categoryOf, flowOf, topCategoryOf } from "#/lib/ledger.ts";
import { change, ratio, subtractMoney, sumMoney, type Money } from "#/lib/money.ts";
import { monthRange, shiftMonth, type Month } from "#/lib/month.ts";
import {
  convertAt,
  noteOf,
  sampleDates,
  sampleStep,
  shiftDate,
  type RateNote,
  type RateTable,
  type Valued,
} from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Breakdown (DESIGN.md, Breakdown): one month of expenses or income by category or by payee, against
// the month before, with what grew and fell, the largest transactions and the months around it.
//
// Amounts come from `flowOf`: transfers, savings moves and debts are never income or expenses, and a refund (income in
// an expense-only category) lowers that category's expenses rather than counting as income. A group's total can so
// go below zero in a month of returns. Each amount is converted at the rate of its own date (nearest sample, see
// `analyticsSampling`).

export interface AnalyticsContext {
  /** Every account, archived too. */
  readonly accountsById: ReadonlyMap<string, Account>;
  readonly tagsById: ReadonlyMap<string, Tag>;
  readonly merchantsById: ReadonlyMap<string, Merchant>;
  /** Rates in the display currency, which is `rates.base`. */
  readonly rates: RateTable;
}

/** The day a month's balance is read on: its last day, or `today` for the current month. */
export const monthEnd = (month: Month, today: string): string => {
  const last = shiftDate(monthRange(month).to, -1);
  return last < today ? last : today;
};

/**
 * Rate dates for Breakdown and Trends over `first`..`last`: the period sampled as Savings does (weekly for a year),
 * from the day before the first month to the last month's end (or today). Month-end balances and every flow use the
 * nearest sample on or before their date, which names its date.
 */
export function analyticsSampling(
  first: Month,
  last: Month,
  today: string,
): { dates: string[]; step: number } {
  const start = shiftDate(monthRange(first).from, -1);
  const end = monthEnd(last, today);
  return { dates: sampleDates(start, end), step: sampleStep(start, end) };
}

export type BreakdownKind = "income" | "expense";
export type BreakdownGrouping = "category" | "payee";

interface Item {
  readonly transaction: Transaction;
  readonly key: string;
  readonly tag: Tag | null;
  readonly payee: string | null;
  /** Subcategory key within a top-level category: the category itself when it has no parent. */
  readonly childKey: string;
  readonly childTag: Tag | null;
  /** Signed: what the transaction adds to `kind`, refunds negative. */
  readonly valued: Valued;
  readonly refund: boolean;
}

/** The key a payee groups under: the merchant's title, else the payee text, case and spacing ignored. */
function payeeOf(t: Transaction, merchants: ReadonlyMap<string, Merchant>): string | null {
  const title = (t.merchant === null ? undefined : merchants.get(t.merchant)?.title) ?? t.payee;
  const trimmed = title?.trim().replace(/\s+/g, " ");
  return trimmed ? trimmed : null;
}

function itemsOf(
  transactions: readonly Transaction[],
  range: { readonly from: string; readonly to: string },
  kind: BreakdownKind,
  grouping: BreakdownGrouping,
  ctx: AnalyticsContext,
): Item[] {
  const items: Item[] = [];
  for (const t of transactions) {
    if (t.date < range.from || t.date >= range.to) continue;
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    if (flow === null || flow.side !== kind) continue;
    const valued = convertAt(flow.amount, t.date, ctx.rates);
    const category = categoryOf(t, ctx.tagsById) ?? null;
    if (grouping === "category") {
      const top = category ? topCategoryOf(category, ctx.tagsById) : null;
      items.push({
        transaction: t,
        key: top?.id ?? "",
        tag: top,
        payee: null,
        childKey: category?.id ?? "",
        childTag: category,
        valued,
        refund: flow.refund,
      });
    } else {
      const payee = payeeOf(t, ctx.merchantsById);
      items.push({
        transaction: t,
        key: payee?.toLocaleLowerCase() ?? "",
        tag: null,
        payee,
        childKey: "",
        childTag: null,
        valued,
        refund: flow.refund,
      });
    }
  }
  return items;
}

export interface BreakdownChild {
  /** The subcategory id; the parent's own id for what was recorded on the parent itself. */
  readonly key: string;
  readonly tag: Tag | null;
  readonly total: Money;
  /** Of the month's total; null when the total is zero. */
  readonly share: number | null;
  /** Of its category's total; null when that is zero. */
  readonly shareOfParent: number | null;
  readonly transactionIds: readonly string[];
}

export interface BreakdownGroup {
  /** Top-level category id, or the lowercased payee; '' for no category or no payee. */
  readonly key: string;
  /** Category grouping: the top-level category; null for uncategorised and for payee grouping. */
  readonly tag: Tag | null;
  /** Payee grouping: the payee as first written; null for no payee and for category grouping. */
  readonly payee: string | null;
  readonly total: Money;
  readonly share: number | null;
  /** The same group in the month before. */
  readonly previous: Money;
  readonly delta: Money;
  /** Relative change; null when the group had nothing the month before. */
  readonly change: number | null;
  /**
   * Category grouping: the subcategories with anything this month, largest first, then what was
   * recorded on the category itself (its own id as the key) when there is any. Empty when nothing
   * this month was on a subcategory, and for payees.
   */
  readonly children: readonly BreakdownChild[];
  readonly transactionIds: readonly string[];
  readonly rates: RateNote;
}

export interface LargestTransaction {
  readonly id: string;
  readonly date: string;
  readonly groupKey: string;
  readonly native: Money;
  readonly value: Money;
  readonly rates: RateNote;
}

export interface MonthBreakdown {
  readonly month: Month;
  readonly kind: BreakdownKind;
  readonly grouping: BreakdownGrouping;
  readonly total: Money;
  readonly previous: Money;
  readonly delta: Money;
  readonly change: number | null;
  /** Groups with anything this month, largest first. */
  readonly groups: readonly BreakdownGroup[];
  /** Groups that grew against the month before, most first; at most `listLimit`. */
  readonly grew: readonly BreakdownGroup[];
  /** Groups that fell, most first, including ones that had nothing this month; at most `listLimit`. */
  readonly fell: readonly BreakdownGroup[];
  /** The month's largest transactions on this side, refunds left out; at most `largestLimit`. */
  readonly largest: readonly LargestTransaction[];
  readonly rates: RateNote;
}

const groupTotals = (items: readonly Item[], base: number) => {
  const byKey = new Map<string, Item[]>();
  for (const item of items) byKey.set(item.key, [...(byKey.get(item.key) ?? []), item]);
  return new Map(
    [...byKey].map(([key, list]) => [
      key,
      {
        list,
        total: sumMoney(
          base,
          list.map((i) => i.valued.money),
        ),
      },
    ]),
  );
};

export function monthBreakdown(
  transactions: readonly Transaction[],
  month: Month,
  kind: BreakdownKind,
  grouping: BreakdownGrouping,
  ctx: AnalyticsContext,
  { listLimit = 5, largestLimit = 10 }: { listLimit?: number; largestLimit?: number } = {},
): MonthBreakdown {
  const base = ctx.rates.base;
  const zero: Money = { units: 0, instrument: base };
  const current = itemsOf(transactions, monthRange(month), kind, grouping, ctx);
  const before = itemsOf(transactions, monthRange(shiftMonth(month, -1)), kind, grouping, ctx);
  const now = groupTotals(current, base);
  const then = groupTotals(before, base);
  const total = sumMoney(
    base,
    current.map((i) => i.valued.money),
  );
  const previous = sumMoney(
    base,
    before.map((i) => i.valued.money),
  );

  const subcategories = (
    entries: readonly (readonly [string, readonly Item[]])[],
    key: string,
    parentTotal: Money,
  ): BreakdownChild[] => {
    // only the category itself: it has nothing to split
    if (entries.every(([childKey]) => childKey === key)) return [];
    const children = entries.map(([childKey, items]) => {
      const childTotal = sumMoney(
        base,
        items.map((i) => i.valued.money),
      );
      return {
        key: childKey,
        tag: items[0]?.childTag ?? null,
        total: childTotal,
        share: ratio(childTotal, total),
        shareOfParent: ratio(childTotal, parentTotal),
        transactionIds: items.map((i) => i.transaction.id),
      };
    });
    // the part on the category itself goes last, after its subcategories
    return children.sort(
      (a, b) => Number(a.key === key) - Number(b.key === key) || b.total.units - a.total.units,
    );
  };

  const group = (key: string): BreakdownGroup => {
    const entry = now.get(key);
    const list = entry?.list ?? [];
    const sample = list[0] ?? then.get(key)?.list[0];
    const value = entry?.total ?? zero;
    const earlier = then.get(key)?.total ?? zero;
    const children = new Map<string, Item[]>();
    if (grouping === "category")
      for (const item of list)
        children.set(item.childKey, [...(children.get(item.childKey) ?? []), item]);
    return {
      key,
      tag: sample?.tag ?? null,
      payee: sample?.payee ?? null,
      total: value,
      share: ratio(value, total),
      previous: earlier,
      delta: subtractMoney(value, earlier),
      change: change(value, earlier),
      children: subcategories([...children], key, value),
      transactionIds: list.map((i) => i.transaction.id),
      rates: noteOf(list.map((i) => i.valued)),
    };
  };

  const groups = [...now.keys()].map(group).sort((a, b) => b.total.units - a.total.units);
  const all = [...groups, ...[...then.keys()].filter((k) => !now.has(k)).map(group)];
  return {
    month,
    kind,
    grouping,
    total,
    previous,
    delta: subtractMoney(total, previous),
    change: change(total, previous),
    groups,
    grew: all
      .filter((g) => g.delta.units > 0)
      .sort((a, b) => b.delta.units - a.delta.units)
      .slice(0, listLimit),
    fell: all
      .filter((g) => g.delta.units < 0)
      .sort((a, b) => a.delta.units - b.delta.units)
      .slice(0, listLimit),
    largest: current
      .filter((i) => !i.refund)
      .sort(
        (a, b) =>
          b.valued.money.units - a.valued.money.units ||
          b.transaction.date.localeCompare(a.transaction.date),
      )
      .slice(0, largestLimit)
      .map((i) => ({
        id: i.transaction.id,
        date: i.transaction.date,
        groupKey: i.key,
        native: i.valued.source,
        value: i.valued.money,
        rates: noteOf([i.valued]),
      })),
    rates: noteOf(current.map((i) => i.valued)),
  };
}

export interface StripMonth {
  readonly month: Month;
  readonly total: Money;
  readonly rates: RateNote;
}

/** Monthly totals of one side for `count` months ending with `last`, oldest first: the month strip. */
export function monthStrip(
  transactions: readonly Transaction[],
  last: Month,
  kind: BreakdownKind,
  ctx: AnalyticsContext,
  count = 12,
): StripMonth[] {
  return Array.from({ length: count }, (_, i) => {
    const month = shiftMonth(last, i - count + 1);
    const items = itemsOf(transactions, monthRange(month), kind, "category", ctx);
    return {
      month,
      total: sumMoney(
        ctx.rates.base,
        items.map((item) => item.valued.money),
      ),
      rates: noteOf(items.map((item) => item.valued)),
    };
  });
}

export interface FoldedGroups {
  /** The largest groups, in order. */
  readonly top: readonly BreakdownGroup[];
  /** Everything after them in one line; null when nothing was folded. */
  readonly rest: {
    readonly total: Money;
    readonly share: number | null;
    readonly count: number;
  } | null;
}

/**
 * The ranked list and the chart show at most `limit` lines: the largest `limit - 1` groups and the
 * rest in one, so a long tail of small payees does not crowd them. Fewer groups are shown as they are.
 */
export function foldGroups(b: MonthBreakdown, limit = 8): FoldedGroups {
  if (b.groups.length <= limit) return { top: b.groups, rest: null };
  const top = b.groups.slice(0, limit - 1);
  const tail = b.groups.slice(limit - 1);
  const total = sumMoney(
    b.total.instrument,
    tail.map((g) => g.total),
  );
  return { top, rest: { total, share: ratio(total, b.total), count: tail.length } };
}
