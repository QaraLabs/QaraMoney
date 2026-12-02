import { flowsOf, type LedgerContext } from "#/lib/ledger.ts";
import type { ConvertedTotal } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

export interface DayGroup {
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly transactions: readonly Transaction[];
  /** The day's spending and earnings in the main currency; transfers are in neither. */
  readonly expenses: ConvertedTotal;
  readonly income: ConvertedTotal;
}

/** Transactions sorted newest first, grouped by day in the same order. */
export function groupByDay(
  transactions: readonly Transaction[],
  context: LedgerContext,
): DayGroup[] {
  const days: { date: string; transactions: Transaction[] }[] = [];
  for (const t of transactions) {
    const last = days.at(-1);
    if (last && last.date === t.date) last.transactions.push(t);
    else days.push({ date: t.date, transactions: [t] });
  }
  return days.map((day) => {
    const flows = flowsOf(day.transactions, context);
    return { ...day, expenses: flows.expenses, income: flows.income };
  });
}
