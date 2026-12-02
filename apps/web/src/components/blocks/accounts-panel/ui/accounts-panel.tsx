import { Link, useSearch } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { CaretDownIcon, EyeIcon, EyeSlashIcon, WarningIcon, UserIcon } from "@phosphor-icons/react";
import { useMemo } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ConvertedAmount } from "#/components/money/converted-amount.tsx";
import { Row, RowContent, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { collapsedGroups, hideSavings } from "#/lib/device-preferences.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import type { AccountGroup } from "#/shared/api/zenmoney/accounts.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { balanceOf, debtsOf, panelGroups, type Debts, type PanelGroup } from "../lib/panel.ts";
import { PanelToggle } from "./accounts-strip.tsx";

// The accounts panel (DESIGN.md, Layout): "Balance" on top, then the groups as ZenMoney names
// them. Selecting an account filters the screen through the `account` search param; selecting
// it again clears it. Shown inline on wide screens and in a sheet on narrow ones.

const groupTitle: Record<AccountGroup, () => string> = {
  accounts: m.accounts_group_accounts,
  savings: m.accounts_group_savings,
  debts: m.accounts_group_debts,
  loans: m.accounts_group_loans,
};

export function AccountsPanel({
  onSelect,
  onCollapse,
}: {
  onSelect?: () => void;
  /** Inline on a wide screen: the panel then has the toggle that collapses it to the strip. */
  onCollapse?: () => void;
}) {
  const state = useLedger();
  const syncNow = useSyncNow();

  if (state.status === "error") {
    return (
      <Alert variant="destructive" className="mx-3 w-auto">
        <WarningIcon />
        <AlertTitle>{m.region_error_title()}</AlertTitle>
        <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
        <AlertAction>
          <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
            {m.sync_retry()}
          </Button>
        </AlertAction>
      </Alert>
    );
  }
  if (state.status === "pending") return <PanelSkeleton />;
  return <PanelContent ledger={state.ledger} onSelect={onSelect} onCollapse={onCollapse} />;
}

function PanelSkeleton() {
  return (
    <div className="flex flex-col gap-7 px-5" aria-busy aria-label={m.status_loading()}>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-8 w-40" />
      </div>
      {[0, 1].map((group) => (
        <div key={group} className="flex flex-col gap-1">
          <Skeleton className="mb-2 h-4 w-32" />
          {[0, 1, 2].map((row) => (
            <div key={row} className="flex h-row-compact items-center gap-3">
              <Skeleton className="size-chip-sm rounded-full" />
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

function PanelContent({
  ledger,
  onSelect,
  onCollapse,
}: {
  ledger: Ledger;
  onSelect?: () => void;
  onCollapse?: () => void;
}) {
  const { account: selected } = useSearch({ strict: false });
  const hidden = useSelector(hideSavings.atom);
  const collapsed = useSelector(collapsedGroups.atom);
  const transactions = useTransactions().data;
  const { balance, groups } = useMemo(
    () => panelGroups(ledger.accounts, ledger.currency, ledger.instruments),
    [ledger],
  );
  const main = ledger.currencyOf(ledger.currency);

  const debtGroup = groups.find((g) => g.group === "debts");
  const debts = useMemo(
    () =>
      debtGroup && transactions
        ? debtsOf(
            transactions,
            new Set(debtGroup.accounts.map((a) => a.id)),
            ledger.merchantsById,
            ledger.currency,
            ledger.instruments,
          )
        : null,
    [debtGroup, transactions, ledger],
  );

  const toggleGroup = (group: AccountGroup, open: boolean) =>
    collapsedGroups.set(open ? collapsed.filter((g) => g !== group) : [...collapsed, group]);

  return (
    <div className="flex flex-col gap-6">
      <div className="relative flex flex-col gap-1 px-5">
        <span className="type-body text-muted-foreground">{m.accounts_balance()}</span>
        <ConvertedAmount
          total={balance}
          currency={main}
          size="headline"
          tone={balance.money.units < 0 ? "negative" : "plain"}
          className="w-fit"
        />
        {onCollapse && (
          <PanelToggle expanded onToggle={onCollapse} className="absolute -top-1 right-3" />
        )}
      </div>
      {groups.map((group) => (
        <Collapsible
          key={group.group}
          open={!collapsed.includes(group.group)}
          onOpenChange={(open) => toggleGroup(group.group, open)}
          className="flex flex-col"
        >
          <GroupHeader
            group={group}
            ledger={ledger}
            hidden={hidden}
            debts={group.group === "debts" ? debts : null}
          />
          <CollapsibleContent className="flex flex-col px-2">
            {group.group === "debts" ? (
              <DebtRows ledger={ledger} debts={debts} />
            ) : (
              group.accounts.map((account) => {
                const value = balanceOf(account);
                const isSelected = selected === account.id;
                return (
                  <Row
                    key={account.id}
                    density="compact"
                    selected={isSelected}
                    aria-current={isSelected ? "true" : undefined}
                    render={
                      <Link
                        to="."
                        search={(prev) => ({
                          ...prev,
                          account: isSelected ? undefined : account.id,
                        })}
                        onClick={onSelect}
                      />
                    }
                  >
                    <AccountGlyph type={account.type} savings={group.group === "savings"} />
                    <RowContent>
                      <RowTitle>{account.title}</RowTitle>
                    </RowContent>
                    <RowTrailing>
                      <Amount
                        value={value}
                        currency={ledger.currencyOf(account.instrument)}
                        tone={value.units < 0 ? "negative" : "plain"}
                        hidden={hidden && group.group === "savings"}
                      />
                    </RowTrailing>
                  </Row>
                );
              })
            )}
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}

function GroupHeader({
  group,
  ledger,
  hidden,
  debts,
}: {
  group: PanelGroup;
  ledger: Ledger;
  hidden: boolean;
  debts: Debts | null;
}) {
  const caps = useShortcutCaps();
  const main = ledger.currencyOf(ledger.currency);
  const title = groupTitle[group.group]();

  return (
    <div className="flex h-11 items-center gap-1 pr-3 pl-5">
      {/* a quiet label over its rows, as the "Balance" label is, not a title */}
      <span className="truncate type-label text-muted-foreground">{title}</span>
      {group.group === "savings" && (
        <Tooltip>
          <TooltipTrigger
            render={
              <Toggle
                size="sm"
                pressed={hidden}
                onPressedChange={(pressed) => hideSavings.set(pressed)}
                aria-label={m.accounts_hide_savings()}
              />
            }
          >
            {hidden ? <EyeSlashIcon /> : <EyeIcon />}
          </TooltipTrigger>
          <TooltipContent>
            {hidden ? m.accounts_show_savings() : m.accounts_hide_savings()}
            <ShortcutKeys keys={caps(shortcuts.hideSavings)} />
          </TooltipContent>
        </Tooltip>
      )}
      <span className="min-w-2 flex-1" />
      {debts ? (
        <span className="shrink-0 type-label text-muted-foreground tabular-nums">
          <Amount value={debts.owedToMe} currency={main} tone="muted" size="label" />
          {" / "}
          <Amount value={debts.iOwe} currency={main} tone="muted" size="label" />
        </span>
      ) : (
        <ConvertedAmount
          total={group.total}
          currency={main}
          size="label"
          // a negative balance is red wherever it shows (DESIGN.md, Amounts)
          tone={
            group.total.money.units < 0
              ? "negative"
              : group.group === "savings"
                ? "savings"
                : "muted"
          }
          hidden={hidden && group.group === "savings"}
        />
      )}
      <CollapsibleTrigger
        render={
          <Button
            variant="quiet"
            size="icon-sm"
            aria-label={m.accounts_group_toggle({ group: title })}
          />
        }
      >
        <CaretDownIcon className="transition-transform duration-150 group-aria-expanded:rotate-180 motion-reduce:transition-none" />
      </CollapsibleTrigger>
    </div>
  );
}

function DebtRows({ ledger, debts }: { ledger: Ledger; debts: Debts | null }) {
  const main = ledger.currencyOf(ledger.currency);
  if (!debts) return null;
  if (debts.people.length === 0) {
    return <p className="px-3 py-2 type-body text-muted-foreground">{m.accounts_no_debts()}</p>;
  }
  return debts.people.map((debt) => (
    <Row key={debt.key} density="compact">
      <IconChip size="sm">
        <UserIcon />
      </IconChip>
      <RowContent>
        <RowTitle>
          {debt.direction === "owed-to-me"
            ? m.accounts_owes_me({ name: debt.name || m.accounts_someone() })
            : m.accounts_i_owe({ name: debt.name || m.accounts_someone() })}
        </RowTitle>
      </RowContent>
      <RowTrailing>
        <Amount value={debt.amount} currency={main} />
      </RowTrailing>
    </Row>
  ));
}
