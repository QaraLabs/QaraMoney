import type { Ledger } from "#/hooks/use-ledger.ts";
import { movementOf, shownAmount } from "#/lib/ledger.ts";
import { convert, type Money } from "#/lib/money.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

// The categories the editor offers before the reader looks for one, as ZenMoney's app does: the
// ones this reader uses most, re-ranked while they type. Each past expense (or income) votes for
// its category; a vote fades with age, counts more the closer its amount is to the one typed, and
// far more when it was paid to the payee chosen. Ranking only: the reader still picks.

/** How long a vote takes to fade to half: a habit from last season still counts, a year-old one less. */
const HALF_LIFE_DAYS = 90;
/** How far apart two amounts may be and still look alike: about ×1.5 either way keeps half the weight. */
const AMOUNT_SPREAD = 0.4;
/** A vote for an amount unlike the typed one keeps this much, so the usual categories stay in reach. */
const AMOUNT_FLOOR = 0.15;
/** A row paid to the chosen payee outweighs this many rows that were not. */
const PAYEE_WEIGHT = 12;

const DAY_MS = 24 * 60 * 60 * 1000;

export interface SuggestionContext {
  readonly kind: "expense" | "income";
  /** What has been typed, once it reads as a positive amount. */
  readonly amount: Money | null;
  /** The editor's payee value: `merchant:<id>`, `payee:<text>` or ''. */
  readonly payee: string;
  readonly today: Date;
}

/**
 * Up to `limit` category ids for a new expense or income, most likely first, from `history` (newest
 * first or in any order). Only categories the editor offers for the kind count: open and shown on
 * that side.
 */
export function suggestCategories(
  history: readonly Transaction[],
  ledger: Ledger,
  { kind, amount, payee, today }: SuggestionContext,
  limit: number,
): string[] {
  const merchant = payee.startsWith("merchant:") ? payee.slice("merchant:".length) : null;
  const payeeText = payee.startsWith("payee:")
    ? payee.slice("payee:".length).trim().toLowerCase()
    : null;
  const scores = new Map<string, number>();

  for (const t of history) {
    if (t.deleted) continue;
    const category = t.tag?.[0];
    if (!category) continue;
    const tag = ledger.tagsById.get(category);
    if (!tag || tag.archive || !(kind === "income" ? tag.showIncome : tag.showOutcome)) continue;
    if (movementOf(t, ledger.accountsById) !== kind) continue;

    const age = Math.max(0, today.getTime() - Date.parse(t.date)) / DAY_MS;
    let score = 0.5 ** (age / HALF_LIFE_DAYS);
    if (amount) score *= AMOUNT_FLOOR + (1 - AMOUNT_FLOOR) * likeness(amount, t, ledger);
    if (
      (merchant !== null && t.merchant === merchant) ||
      (payeeText && t.payee?.trim().toLowerCase() === payeeText)
    ) {
      score *= PAYEE_WEIGHT;
    }
    scores.set(category, (scores.get(category) ?? 0) + score);
  }

  return [...scores]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id);
}

/**
 * How alike the typed amount and a row's are, 1 for the same and towards 0 as they part: compared on
 * a log scale, so 500 against 700 is as close as 5 000 against 7 000. A row in another currency is
 * converted to the typed one at today's rate first; one that cannot be converted is not alike.
 */
function likeness(amount: Money, t: Transaction, ledger: Ledger): number {
  const shown = shownAmount(t, movementOf(t, ledger.accountsById));
  let other: Money;
  try {
    other = convert(shown, amount.instrument, ledger.instruments).money;
  } catch {
    return 0;
  }
  if (other.units <= 0 || amount.units <= 0) return 0;
  // a ratio of two amounts in one currency, for ranking only: no money is computed from it
  const distance = Math.log(amount.units / other.units) / AMOUNT_SPREAD;
  return Math.exp(-(distance * distance) / 2);
}
