import { balanceHistory } from "#/lib/ledger.ts";
import { sumMoney, type Money } from "#/lib/money.ts";
import { convertAt, noteOf, type RateNote, type RateTable, type Valued } from "#/lib/rates.ts";
import {
  ACCOUNT_GROUPS,
  accountGroup,
  type Account,
  type AccountGroup,
} from "#/shared/api/zenmoney/accounts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// Net worth on a day, by account group: what Trends draws month by month and Year in review reads
// at a year's ends. Balances are rebuilt backwards from today's (`balanceHistory`, which documents
// the limits) and converted at the rate of their own date.

export interface NetWorth {
  /** The balances are at the end of this day. */
  readonly date: string;
  /** Converted value per account group, every group present (zero when empty). Loans and owed debts are negative. */
  readonly byGroup: ReadonlyMap<AccountGroup, Money>;
  readonly total: Money;
  readonly rates: RateNote;
}

/**
 * Net worth at the end of each of `dates` (ascending 'YYYY-MM-DD'), by account group (`accountGroup`:
 * Cards and accounts, Savings, Debts, Loans). Pass every account but service ones, archived too: an
 * archived account still held money in the past.
 */
export function netWorthOn(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  dates: readonly string[],
  rates: RateTable,
): NetWorth[] {
  const history = balanceHistory(accounts, transactions, dates);
  return dates.map((date, i) => {
    const byGroup = new Map<AccountGroup, Money>(
      ACCOUNT_GROUPS.map((g) => [g, { units: 0, instrument: rates.base }]),
    );
    const used: Valued[] = [];
    for (const a of accounts) {
      const balance = history.get(a.id)?.[i];
      if (!balance || balance.units === 0) continue;
      const valued = convertAt(balance, date, rates);
      used.push(valued);
      const group = accountGroup(a);
      const sum = byGroup.get(group)?.units ?? 0;
      byGroup.set(group, { units: sum + valued.money.units, instrument: rates.base });
    }
    return {
      date,
      byGroup,
      total: sumMoney(rates.base, byGroup.values()),
      rates: noteOf(used),
    };
  });
}
