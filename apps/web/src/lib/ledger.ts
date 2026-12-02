import { accountGroup, type Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import {
  negate,
  totalConverted,
  transactionKind,
  transactionLegs,
  type ConvertedTotal,
  type InstrumentId,
  type Money,
  type Rate,
} from "./money.ts";

// What a transaction means for the reader: earned, spent, moved between own accounts, moved into or out of
// savings, or a debt. Totals are built from these meanings, so a transfer is never income or an expense, and a
// total in the main currency is always an explicit conversion that names its rate date.

export interface LedgerContext {
  /** The main currency totals are converted into. */
  readonly currency: InstrumentId;
  readonly rates: ReadonlyMap<InstrumentId, Rate>;
  /** Every account, archived too. */
  readonly accountsById: ReadonlyMap<string, Account>;
}

export type Movement = "income" | "expense" | "transfer" | "to-savings" | "from-savings" | "debt";

export const isSavingsAccount = (account: Account | undefined): boolean =>
  account !== undefined && accountGroup(account) === "savings";

export function movementOf(t: Transaction, accountsById: ReadonlyMap<string, Account>): Movement {
  const kind = transactionKind(t, accountsById);
  if (kind !== "transfer") return kind;
  const into = isSavingsAccount(accountsById.get(t.incomeAccount ?? ""));
  const outOf = isSavingsAccount(accountsById.get(t.outcomeAccount ?? ""));
  if (into && !outOf) return "to-savings";
  if (outOf && !into) return "from-savings";
  return "transfer";
}

/** The amount a row shows: what was earned for income, what left the account otherwise. */
export function shownAmount(t: Transaction, movement: Movement): Money {
  const legs = transactionLegs(t);
  return movement === "income" ? legs.income : legs.outcome;
}

/** The other side of a transfer when it arrived in another currency, else null. */
export function counterAmount(t: Transaction, movement: Movement): Money | null {
  if (movement === "income" || movement === "expense") return null;
  const legs = transactionLegs(t);
  return legs.income.instrument === legs.outcome.instrument ? null : legs.income;
}

/** The category: the first tag. */
export const categoryOf = (
  t: Pick<Transaction, "tag">,
  tagsById: ReadonlyMap<string, Tag>,
): Tag | undefined => (t.tag?.[0] === undefined ? undefined : tagsById.get(t.tag[0]));

/** The top-level category of a tag (ZenMoney allows one parent level). */
export const topCategoryOf = (tag: Tag, tagsById: ReadonlyMap<string, Tag>): Tag =>
  (tag.parent === null ? undefined : tagsById.get(tag.parent)) ?? tag;

export interface Flows {
  readonly income: ConvertedTotal;
  readonly expenses: ConvertedTotal;
  /** Between own accounts, savings included; never income or expenses. */
  readonly transfers: ConvertedTotal;
  /** Net: into savings accounts minus out of them. */
  readonly movedToSavings: ConvertedTotal;
}

/** Income, expenses, transfers and net savings of some live transactions, in the main currency. */
export function flowsOf(transactions: Iterable<Transaction>, context: LedgerContext): Flows {
  const income: Money[] = [];
  const expenses: Money[] = [];
  const transfers: Money[] = [];
  const savings: Money[] = [];
  for (const t of transactions) {
    if (t.deleted) continue;
    const movement = movementOf(t, context.accountsById);
    const legs = transactionLegs(t);
    switch (movement) {
      case "income":
        income.push(legs.income);
        break;
      case "expense":
        expenses.push(legs.outcome);
        break;
      case "to-savings":
        transfers.push(legs.outcome);
        savings.push(legs.income);
        break;
      case "from-savings":
        transfers.push(legs.outcome);
        savings.push(negate(legs.outcome));
        break;
      case "transfer":
        transfers.push(legs.outcome);
        break;
      case "debt":
        break;
    }
  }
  const total = (items: Money[]) => totalConverted(context.currency, items, context.rates);
  return {
    income: total(income),
    expenses: total(expenses),
    transfers: total(transfers),
    movedToSavings: total(savings),
  };
}

/** The older of several rate dates, ignoring totals that converted nothing. */
export function oldestRateDate(...totals: readonly ConvertedTotal[]): number | null {
  const dates = totals.map((t) => t.rateDate).filter((d): d is number => d !== null);
  return dates.length === 0 ? null : Math.min(...dates);
}
