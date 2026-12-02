import {
  money,
  negate,
  sumMoney,
  totalConverted,
  transactionLegs,
  type ConvertedTotal,
  type InstrumentId,
  type Money,
  type Rate,
} from "#/lib/money.ts";
import { groupAccounts, type Account, type AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The numbers of the accounts panel (DESIGN.md, Layout): "Balance" over the in-balance accounts, a converted
// total per group, and the debts per person. Every total is converted to the main currency and keeps the date of
// the oldest rate it used.

export interface PanelGroup {
  readonly group: AccountGroup;
  readonly accounts: readonly Account[];
  readonly total: ConvertedTotal;
}

/** An account's server-computed balance, in its own currency. */
export const balanceOf = (a: Account): Money => money(a.balance, a.instrument);

export function panelGroups(
  accounts: readonly Account[],
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): { readonly balance: ConvertedTotal; readonly groups: readonly PanelGroup[] } {
  return {
    balance: totalConverted(currency, accounts.filter((a) => a.inBalance).map(balanceOf), rates),
    groups: groupAccounts(accounts).map(({ group, accounts: list }) => ({
      group,
      accounts: list,
      total: totalConverted(currency, list.map(balanceOf), rates),
    })),
  };
}

export interface Debt {
  /** The merchant id, else the payee text. */
  readonly key: string;
  readonly name: string;
  readonly direction: "owed-to-me" | "i-owe";
  /** What is owed, positive, in the main currency. */
  readonly amount: Money;
}

export interface Debts {
  readonly people: readonly Debt[];
  readonly owedToMe: Money;
  readonly iOwe: Money;
  readonly rateDate: number | null;
}

/**
 * Debts per person from the transfers that touch a debt account: money into the debt account is lent (owed to me),
 * money out of it is borrowed or paid back. People whose debts are settled are left out.
 */
export function debtsOf(
  transactions: Iterable<Transaction>,
  debtAccounts: ReadonlySet<string>,
  merchantsById: ReadonlyMap<string, Merchant>,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): Debts {
  const byPerson = new Map<string, { name: string; legs: Money[] }>();
  for (const t of transactions) {
    if (t.deleted) continue;
    const into = t.incomeAccount !== null && debtAccounts.has(t.incomeAccount);
    const outOf = t.outcomeAccount !== null && debtAccounts.has(t.outcomeAccount);
    if (into === outOf) continue;
    const merchant = t.merchant === null ? undefined : merchantsById.get(t.merchant);
    const name = merchant?.title ?? t.payee?.trim() ?? "";
    const key = merchant?.id ?? name;
    const legs = transactionLegs(t);
    const signed = into ? legs.income : negate(legs.outcome);
    const person = byPerson.get(key) ?? { name, legs: [] };
    person.legs.push(signed);
    byPerson.set(key, person);
  }
  let rateDate: number | null = null;
  const people: Debt[] = [];
  for (const [key, { name, legs }] of byPerson) {
    const total = totalConverted(currency, legs, rates);
    if (total.rateDate !== null) rateDate = Math.min(rateDate ?? total.rateDate, total.rateDate);
    if (total.money.units > 0)
      people.push({ key, name, direction: "owed-to-me", amount: total.money });
    if (total.money.units < 0)
      people.push({ key, name, direction: "i-owe", amount: negate(total.money) });
  }
  people.sort((a, b) => a.name.localeCompare(b.name));
  const owed = (direction: Debt["direction"]) =>
    sumMoney(
      currency,
      people.filter((p) => p.direction === direction).map((p) => p.amount),
    );
  return { people, owedToMe: owed("owed-to-me"), iOwe: owed("i-owe"), rateDate };
}
