import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// One category or payee set on many transactions at once. Only income and expenses take them: a
// transfer has no category and a debt's payee is the person, so those rows keep theirs.

export interface BulkChange {
  /** Replaces the row's categories. */
  readonly category?: string;
  readonly merchant?: Merchant;
}

/** The rows that change, ready to save; income and expenses only. */
export function bulkEdit(rows: readonly Transaction[], change: BulkChange): Transaction[] {
  return rows
    .filter((t) => t.incomeAccount !== null && t.incomeAccount === t.outcomeAccount)
    .map((t) => ({
      ...t,
      ...(change.category === undefined ? {} : { tag: [change.category] }),
      ...(change.merchant === undefined
        ? {}
        : { merchant: change.merchant.id, payee: change.merchant.title }),
    }));
}
