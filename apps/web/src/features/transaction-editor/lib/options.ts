import type { Ledger } from "#/hooks/use-ledger.ts";
import { topCategoryOf } from "#/lib/ledger.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";

import type { EditorKind } from "./draft.ts";

// What the editor's pickers offer. The open lists hold what a new transaction may use; the
// transaction's own choice is always among them, even when it would not be offered any more (an
// archived account or category), so a field never shows a choice its list lacks.

export interface AccountOption {
  readonly value: string;
  readonly label: string;
  /** Undefined for an id the replica no longer shows: a deleted account, or another client's data. */
  readonly account: Account | undefined;
}

/**
 * The accounts an account field offers: the open ones, less the debt account (Lent and Borrowed
 * write to it themselves; it is never picked), then `current` when it is not
 * one of them: an archived account, the debt account an old row was entered on, or an account that
 * is gone, named "Deleted account" (`unknown`) rather than by its id.
 */
export function accountOptions(ledger: Ledger, current: string, unknown: string): AccountOption[] {
  const offered = ledger.accounts.filter((a) => a.type !== "debt");
  const options: AccountOption[] = offered.map((a) => ({
    value: a.id,
    label: a.title,
    account: a,
  }));
  if (current === "" || offered.some((a) => a.id === current)) return options;
  const account = ledger.accountsById.get(current);
  return [...options, { value: current, label: account?.title ?? unknown, account }];
}

export interface CategoryOption {
  readonly value: string;
  /** "Food › Groceries" for a subcategory. */
  readonly label: string;
}

/**
 * The categories offered for an expense or an income: the open ones shown on that side, plus every
 * chosen one (archived, or from the other side), by label in the reader's language.
 */
export function categoryOptions(
  ledger: Ledger,
  kind: EditorKind,
  chosen: readonly string[],
  locale: string,
): CategoryOption[] {
  return ledger.tags
    .filter(
      (t) =>
        chosen.includes(t.id) || (!t.archive && (kind === "income" ? t.showIncome : t.showOutcome)),
    )
    .map((t) => {
      const top = topCategoryOf(t, ledger.tagsById);
      return { value: t.id, label: top.id === t.id ? t.title : `${top.title} › ${t.title}` };
    })
    .sort((a, b) => a.label.localeCompare(b.label, locale));
}
