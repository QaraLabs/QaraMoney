import type { Merchant } from "#/shared/api/zenmoney/merchants.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The payees screen lists ZenMoney's payee records (merchants). A transaction with only a typed
// payee and no record is not one of them: it has nothing to rename, merge or delete.

export interface PayeeEntry {
  readonly merchant: Merchant;
  /** Live transactions linked to it. */
  readonly count: number;
}

const fold = (text: string) => text.toLocaleLowerCase().replaceAll("ё", "е").trim();

/** Live transactions per merchant id. */
export function merchantUsage(transactions: readonly Transaction[]): Map<string, number> {
  const usage = new Map<string, number>();
  for (const t of transactions) {
    if (t.deleted || t.merchant === null) continue;
    usage.set(t.merchant, (usage.get(t.merchant) ?? 0) + 1);
  }
  return usage;
}

/**
 * The payees whose name holds every word of `query`, by name, so duplicates ("Green Market",
 * "GREEN MARKET") sit next to each other.
 */
export function payeeEntries(
  merchants: readonly Merchant[],
  usage: ReadonlyMap<string, number>,
  query: string,
  locale: string,
): PayeeEntry[] {
  const words = fold(query).split(/\s+/).filter(Boolean);
  return merchants
    .filter((merchant) => {
      const title = fold(merchant.title);
      return words.every((word) => title.includes(word));
    })
    .sort(
      (a, b) =>
        a.title.localeCompare(b.title, locale, { sensitivity: "base" }) ||
        a.title.localeCompare(b.title, locale),
    )
    .map((merchant) => ({ merchant, count: usage.get(merchant.id) ?? 0 }));
}
