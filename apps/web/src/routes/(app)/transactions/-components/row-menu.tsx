import { Link } from "@tanstack/react-router";
import { CopyIcon, FunnelSimpleIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuGroup,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
} from "#/components/ui/context-menu.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryOf } from "#/lib/ledger.ts";
import { quoteValue, type FilterKey } from "#/lib/transaction-query.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// A row's right-click menu: duplicate it, or turn the list into a search for its payee, its
// category or one of its accounts. Each filter replaces the search, keeps the month, and is a
// link like the search itself, so it opens in a new tab too.
export function RowMenu({
  transaction: t,
  ledger,
  children,
}: {
  transaction: Transaction;
  ledger: Ledger;
  children: ReactNode;
}) {
  const merchant = t.merchant === null ? undefined : ledger.merchantsById.get(t.merchant);
  const payee = merchant?.title ?? t.payee;
  const category = categoryOf(t, ledger.tagsById);
  const accounts = [
    ...new Set(
      [t.outcomeAccount, t.incomeAccount].flatMap(
        (id) => ledger.accountsById.get(id ?? "")?.title ?? [],
      ),
    ),
  ];

  const filter = (key: FilterKey, value: string) => (
    <Link
      to="/transactions"
      search={(prev) => ({
        ...prev,
        q: `${key}:${quoteValue(value)}`,
        open: undefined,
        copy: undefined,
      })}
    />
  );

  return (
    <ContextMenu>
      <ContextMenuTrigger>{children}</ContextMenuTrigger>
      <ContextMenuContent>
        <ContextMenuItem
          render={
            <Link to="/transactions" search={(prev) => ({ ...prev, open: "new", copy: t.id })} />
          }
        >
          <CopyIcon />
          {m.editor_duplicate()}
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuGroup>
          {payee && (
            <ContextMenuItem render={filter("payee", payee)}>
              <MagnifyingGlassIcon />
              {m.tx_menu_payee({ payee })}
            </ContextMenuItem>
          )}
          {category && (
            <ContextMenuItem render={filter("category", category.title)}>
              <FunnelSimpleIcon />
              {m.tx_menu_category({ category: category.title })}
            </ContextMenuItem>
          )}
          {accounts.map((account) => (
            <ContextMenuItem key={account} render={filter("account", account)}>
              <FunnelSimpleIcon />
              {m.tx_menu_account({ account })}
            </ContextMenuItem>
          ))}
        </ContextMenuGroup>
      </ContextMenuContent>
    </ContextMenu>
  );
}
