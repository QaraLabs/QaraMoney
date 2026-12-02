import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryOf, topCategoryOf } from "#/lib/ledger.ts";
import { toDecimalString, toUnits } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

type Lookups = Pick<Ledger, "tagsById" | "accountsById" | "merchantsById">;

const fold = (text: string) => text.toLocaleLowerCase().replaceAll("ё", "е");

/**
 * Whether a transaction matches what was typed in the search: every word must appear in the payee, the comment,
 * the category (or its parent), an account name, or the start of either amount ("31240", "31 240", "31240,5").
 */
export function matchesSearch(t: Transaction, query: string, lookups: Lookups): boolean {
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const category = categoryOf(t, lookups.tagsById);
  const merchant = t.merchant === null ? undefined : lookups.merchantsById.get(t.merchant);
  const text = fold(
    [
      t.payee,
      t.comment,
      merchant?.title,
      category?.title,
      category ? topCategoryOf(category, lookups.tagsById).title : undefined,
      lookups.accountsById.get(t.incomeAccount ?? "")?.title,
      lookups.accountsById.get(t.outcomeAccount ?? "")?.title,
    ]
      .filter(Boolean)
      .join("\n"),
  );
  const amounts = [t.income, t.outcome]
    .filter((amount) => amount > 0)
    .map((amount) => toDecimalString(toUnits(amount)));
  // a number typed with grouping spaces is one word to the reader: "31 240"
  const digits = fold(query).replace(/[\s ]/g, "").replace(",", ".");
  const amountMatch = /^\d+(\.\d*)?$/.test(digits) && amounts.some((a) => a.startsWith(digits));
  return amountMatch || words.every((word) => text.includes(word));
}
