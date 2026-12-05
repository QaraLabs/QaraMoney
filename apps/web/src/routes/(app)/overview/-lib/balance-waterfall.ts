import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { balanceHistory, flowOf } from "#/lib/ledger.ts";
import {
  negate,
  subtractMoney,
  sumMoney,
  transactionLegs,
  type Legs,
  type Money,
} from "#/lib/money.ts";
import {
  convertAt,
  convertLeg,
  noteOf,
  shiftDate,
  type RateNote,
  type Valued,
} from "#/lib/rates.ts";
import { accountGroup, type Account } from "#/shared/api/zenmoney/accounts.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The balance waterfall (DESIGN.md, Overview): how a set of accounts, cards and accounts unless the
// reader picks others, went from its opening balance to its closing one over a period. Every live
// transaction that touches the set falls in one bar:
//
// | Shape                                                  | Bar                              |
// | ------------------------------------------------------ | -------------------------------- |
// | one account of the set, income or expense (`flowOf`)  | income or expenses (refunds net) |
// | the other side is a debt or a loan account            | debts                            |
// | the other side is any other account outside the set   | transfers in or transfers out    |
// | both sides in the set                                 | none; a currency spread is rates |
//
// An account whose first transaction falls in the period opens it at zero, and its opening balance
// (`startBalance`) is the "new accounts" bar. Exchange-rate change is the residual, so the bars add
// up exactly. When the period has not ended, the balance is read today, and what is still to come
// before its end (planned operations and transactions dated later) is one more bar: the closing
// balance is then what the set is expected to hold.

export const BALANCE_KINDS = [
  "income",
  "expenses",
  "transfers-in",
  "transfers-out",
  "debts",
  "new-accounts",
  "exchange-rate",
  "planned",
] as const;
export type BalanceKind = (typeof BALANCE_KINDS)[number];

export interface BalanceInput {
  /** Every account, archived too. */
  readonly accounts: readonly Account[];
  /** Every transaction: balances are rebuilt back from today, and an account's first one dates it. */
  readonly transactions: readonly Transaction[];
  /** Planned operations of the period. */
  readonly markers: readonly ReminderMarker[];
  readonly ids: ReadonlySet<string>;
  /** Inclusive `from`, exclusive `to`, as `monthRange` gives. */
  readonly period: { readonly from: string; readonly to: string };
  readonly today: string;
  readonly ctx: AnalyticsContext;
}

export interface BalanceBar {
  readonly kind: BalanceKind;
  /** Signed effect on the set. */
  readonly value: Money;
  readonly transactionIds: readonly string[];
  readonly rates: RateNote;
}

export interface BalanceWaterfall {
  readonly opening: { readonly value: Money; readonly date: string; readonly rates: RateNote };
  /** On the period's last day: with the planned bar, what the set is expected to hold. */
  readonly closing: { readonly value: Money; readonly date: string; readonly rates: RateNote };
  /** Every kind of BALANCE_KINDS, in that order. opening + Σ value = closing, exactly. */
  readonly buckets: readonly BalanceBar[];
}

interface Item extends Valued {
  readonly id: string;
}

/** The bar of one live transaction touching the set, signed; null for a move inside the set. */
function itemOf(t: Transaction, ids: ReadonlySet<string>, ctx: AnalyticsContext) {
  const into = t.incomeAccount !== null && ids.has(t.incomeAccount);
  const outOf = t.outcomeAccount !== null && ids.has(t.outcomeAccount);
  if (!into && !outOf) return null;
  const legs = transactionLegs(t);
  if (t.incomeAccount === t.outcomeAccount) {
    const flow = flowOf(t, ctx.accountsById, ctx.tagsById);
    const income = flow?.side === "income" || (flow === null && legs.income.units > 0);
    const amount = flow?.amount ?? (income ? legs.income : legs.outcome);
    const valued = convertAt(income ? amount : negate(amount), t.date, ctx.rates);
    return { kind: income ? "income" : "expenses", valued } as const;
  }
  if (into && outOf) return null;
  const other = ctx.accountsById.get((into ? t.outcomeAccount : t.incomeAccount) ?? "");
  const group = other === undefined ? null : accountGroup(other);
  const valued = into
    ? convertLeg(legs.income, legs.outcome, t.date, ctx.rates)
    : convertLeg(negate(legs.outcome), legs.income, t.date, ctx.rates);
  const kind =
    group === "debts" || group === "loans" ? "debts" : into ? "transfers-in" : "transfers-out";
  return { kind, valued } as const;
}

/** What one operation still to come does to the set, net; zero for a move inside it. */
function plannedOf(
  t: Legs & { readonly date: string },
  ids: ReadonlySet<string>,
  ctx: AnalyticsContext,
): Valued[] {
  const legs = transactionLegs(t);
  const into = t.incomeAccount !== null && ids.has(t.incomeAccount);
  const outOf = t.outcomeAccount !== null && ids.has(t.outcomeAccount);
  return [
    ...(into && legs.income.units > 0 ? [convertAt(legs.income, t.date, ctx.rates)] : []),
    ...(outOf && legs.outcome.units > 0
      ? [convertAt(negate(legs.outcome), t.date, ctx.rates)]
      : []),
  ];
}

export function balanceWaterfall(input: BalanceInput): BalanceWaterfall {
  const { ids, ctx, period, today } = input;
  const base = ctx.rates.base;
  const accounts = input.accounts.filter((a) => ids.has(a.id));
  const openingDate = shiftDate(period.from, -1);
  const lastDay = shiftDate(period.to, -1);
  // read today while the period runs; never before its opening
  const readDate = lastDay < today ? lastDay : today < openingDate ? openingDate : today;
  const live = input.transactions.filter((t) => !t.deleted);

  // an account whose first transaction is in the period did not exist before it
  const first = new Map<string, string>();
  for (const t of live)
    for (const id of [t.incomeAccount, t.outcomeAccount])
      if (id !== null && ids.has(id) && (first.get(id) ?? "9999") > t.date) first.set(id, t.date);
  const isNew = (id: string) => {
    const date = first.get(id);
    return date !== undefined && date >= period.from && date <= readDate;
  };

  const history = balanceHistory(accounts, live, [openingDate, readDate]);
  const value = (index: 0 | 1, date: string, skipNew: boolean) => {
    const items = accounts
      .filter((a) => !(skipNew && isNew(a.id)))
      .map((a) =>
        convertAt(
          history.get(a.id)?.[index] ?? { units: 0, instrument: a.instrument },
          date,
          ctx.rates,
        ),
      );
    return {
      value: sumMoney(
        base,
        items.map((i) => i.money),
      ),
      rates: noteOf(items.filter((i) => i.source.units !== 0)),
    };
  };
  const opening = value(0, openingDate, true);
  const closing = value(1, readDate, false);

  const items = new Map<BalanceKind, Item[]>(BALANCE_KINDS.map((k) => [k, []]));
  const later: Valued[] = [];
  for (const t of live) {
    if (t.date < period.from || t.date >= period.to) continue;
    if (t.date > readDate) {
      later.push(...plannedOf(t, ids, ctx));
      continue;
    }
    const item = itemOf(t, ids, ctx);
    if (item) items.get(item.kind)?.push({ ...item.valued, id: t.id });
  }
  for (const a of accounts) {
    const start = history.get(a.id)?.[0];
    if (isNew(a.id) && start && start.units !== 0)
      items
        .get("new-accounts")
        ?.push({ ...convertAt(start, first.get(a.id) ?? openingDate, ctx.rates), id: "" });
  }
  for (const p of input.markers)
    if (p.state === "planned" && p.date >= today && p.date >= period.from && p.date < period.to)
      later.push(...plannedOf(p, ids, ctx));

  const bar = (kind: BalanceKind): BalanceBar => {
    const list = items.get(kind) ?? [];
    return {
      kind,
      value: sumMoney(
        base,
        list.map((i) => i.money),
      ),
      transactionIds: list.flatMap((i) => (i.id === "" ? [] : [i.id])),
      rates: noteOf(list),
    };
  };
  const counted = BALANCE_KINDS.filter((k) => k !== "exchange-rate" && k !== "planned").map(bar);
  const explained = sumMoney(base, [opening.value, ...counted.map((b) => b.value)]);
  const exchange: BalanceBar = {
    kind: "exchange-rate",
    value: subtractMoney(closing.value, explained),
    transactionIds: [],
    rates: noteOf([opening.rates, closing.rates]),
  };
  const planned: BalanceBar = {
    kind: "planned",
    value: sumMoney(
      base,
      later.map((v) => v.money),
    ),
    transactionIds: [],
    rates: noteOf(later),
  };
  return {
    opening: { ...opening, date: openingDate },
    closing: {
      value: sumMoney(base, [closing.value, planned.value]),
      date: lastDay,
      rates: noteOf([closing.rates, planned.rates]),
    },
    buckets: [...counted, exchange, planned],
  };
}
