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

/** The debt account -> debts; the savings flag -> savings; loan or deposit -> loans; everything else -> accounts. */
export function accountGroup(a: Pick<Account, "type" | "savings">): AccountGroup {
  if (a.type === "debt") return "debts";
  if (a.savings) return "savings";
  if (a.type === "loan" || a.type === "deposit") return "loans";
  return "accounts";
}

/** Non-empty groups in panel order, accounts by title within each. */
export function groupAccounts(
  accounts: Iterable<Account>,
): { readonly group: AccountGroup; readonly accounts: readonly Account[] }[] {
  const byGroup = new Map<AccountGroup, Account[]>();
  for (const a of accounts) {
    const group = accountGroup(a);
    byGroup.set(group, [...(byGroup.get(group) ?? []), a]);
  }
  return ACCOUNT_GROUPS.flatMap((group) => {
    const list = byGroup.get(group);
    return list ? [{ group, accounts: list.sort((x, y) => x.title.localeCompare(y.title)) }] : [];
  });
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
