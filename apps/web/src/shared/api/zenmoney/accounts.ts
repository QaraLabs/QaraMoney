// Accounts, grouped as ZenMoney groups them. Another client's service data account never appears here.
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";

import type { Collection } from "./replica";
import type { Account } from "./schema";
import { toRows, useCollection, useReplica } from "./session";

export type { Account };

export type AccountGroup = "accounts" | "savings" | "debts" | "loans";
/** The order of the accounts panel: Cards and accounts, Savings, Debts, Loans. */
export const ACCOUNT_GROUPS: readonly AccountGroup[] = ["accounts", "savings", "debts", "loans"];

/**
 * The debt account -> debts; the savings flag or a deposit -> savings; a loan -> loans; everything else (cash, cards,
 * bank and e-money accounts) -> accounts. ZenMoney's API has no group field: `type` is one of cash, ccard, checking,
 * loan, deposit, emoney, debt, and `savings` is a flag. A deposit is savings whether or not it carries the flag, as the
 * Savings screen's default set (`defaultSavingsIds`) counts it, so the panel and that screen agree.
 */
export function accountGroup(a: Pick<Account, "type" | "savings">): AccountGroup {
  if (a.type === "debt") return "debts";
  if (a.savings || a.type === "deposit") return "savings";
  if (a.type === "loan") return "loans";
  return "accounts";
}

export interface AccountGroupRows {
  readonly group: AccountGroup;
  /** Open accounts, by title. */
  readonly accounts: readonly Account[];
  /** Archived accounts, by title. */
  readonly archived: readonly Account[];
}

/**
 * Every group in panel order, empty ones too (ZenMoney always shows all four), with the open and the archived
 * accounts of each by title.
 */
export function groupAccounts(accounts: Iterable<Account>): AccountGroupRows[] {
  const open = new Map<AccountGroup, Account[]>(ACCOUNT_GROUPS.map((group) => [group, []]));
  const archived = new Map<AccountGroup, Account[]>(ACCOUNT_GROUPS.map((group) => [group, []]));
  for (const a of accounts) (a.archive ? archived : open).get(accountGroup(a))?.push(a);
  const byTitle = (x: Account, y: Account) => x.title.localeCompare(y.title);
  return ACCOUNT_GROUPS.map((group) => ({
    group,
    accounts: (open.get(group) ?? []).sort(byTitle),
    archived: (archived.get(group) ?? []).sort(byTitle),
  }));
}

const selectActive = (c: Collection<Account>) => c.list.filter((a) => !a.archive);
const selectAll = (c: Collection<Account>) => c.list;

/**
 * Accounts with their server-computed `balance` (native currency). Archived ones only with `archived: true`.
 * `balance` updates when the server answers a save, not optimistically.
 */
export function useAccounts({ archived = false }: { archived?: boolean } = {}) {
  return useCollection("account", archived ? selectAll : selectActive);
}

export function useAccount(id: string | undefined) {
  const select = useCallback(
    (c: Collection<Account>) => (id === undefined ? undefined : c.byId.get(id)),
    [id],
  );
  return useCollection("account", select);
}

/** Saves whole edited rows (rename, archive, in-balance). */
export function useSaveAccount() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Account | readonly Account[]) => replica().save({ account: toRows(rows) }),
  });
}
