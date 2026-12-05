import {
  categoryOf,
  isUndated,
  movementOf,
  topCategoryOf,
  type LedgerContext,
} from "#/lib/ledger.ts";
import { totalConverted, transactionLegs, type ConvertedTotal, type Money } from "#/lib/money.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

export interface CategoryTotal {
  /** The top-level category; null for what has no category. */
  readonly tag: Tag | null;
  readonly total: ConvertedTotal;
}

/**
 * The listed expenses by top-level category, largest first, as the rows read them: at ZenMoney's
 * current rates, a refund on its own row and not netted (the Summary pane beside the list; reports
 * net refunds and convert at each date's rate). An opening amount is not an expense.
 */
export function expensesByCategory(
  transactions: Iterable<Transaction>,
  context: LedgerContext & { readonly tagsById: ReadonlyMap<string, Tag> },
): CategoryTotal[] {
  const byTag = new Map<string, { tag: Tag | null; items: Money[] }>();
  for (const t of transactions) {
    if (t.deleted || isUndated(t) || movementOf(t, context.accountsById) !== "expense") continue;
    const category = categoryOf(t, context.tagsById);
    const tag = category ? topCategoryOf(category, context.tagsById) : null;
    const key = tag?.id ?? "";
    const line = byTag.get(key) ?? { tag, items: [] };
    line.items.push(transactionLegs(t).outcome);
    byTag.set(key, line);
  }
  return [...byTag.values()]
    .map(({ tag, items }) => ({
      tag,
      total: totalConverted(context.currency, items, context.rates),
    }))
    .sort((a, b) => b.total.money.units - a.total.money.units);
}
