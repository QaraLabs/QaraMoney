import { CaretDownIcon } from "@phosphor-icons/react";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { money } from "#/components/charts/chart-theme.ts";
import { WaterfallCard, type WaterfallSteps } from "#/components/charts/waterfall-card.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { hiddenGroups } from "#/lib/device-preferences.ts";
import { monthRange, type Month } from "#/lib/month.ts";
import { accountGroup } from "#/shared/api/zenmoney/accounts.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { balanceWaterfall, type BalanceKind } from "../-lib/balance-waterfall.ts";

// Balance on accounts (DESIGN.md, Overview): the month's waterfall for cards and accounts, or the
// accounts picked in its menu (`balance` in the URL).

const route = getRouteApi("/(app)/overview/");

const COLOR: Record<BalanceKind, string> = {
  income: money.income,
  expenses: "var(--chart-2)",
  "transfers-in": money.transfer,
  "transfers-out": "var(--chart-2)",
  debts: money.transfer,
  "new-accounts": money.transfer,
  "exchange-rate": money.transfer,
  planned: "var(--chart-4)",
};

const STEPS: WaterfallSteps<BalanceKind> = {
  label: (kind) =>
    ({
      income: m.overview_balance_income(),
      expenses: m.overview_balance_expenses(),
      "transfers-in": m.overview_balance_transfers_in(),
      "transfers-out": m.overview_balance_transfers_out(),
      debts: m.overview_balance_debts(),
      "new-accounts": m.overview_balance_new_accounts(),
      "exchange-rate": m.savings_bucket_exchange_rate(),
      planned: m.overview_balance_planned(),
    })[kind],
  barLabel: (kind) =>
    ({
      income: m.overview_balance_bar_income(),
      expenses: m.overview_balance_bar_expenses(),
      "transfers-in": m.overview_balance_bar_transfers_in(),
      "transfers-out": m.overview_balance_bar_transfers_out(),
      debts: m.overview_balance_bar_debts(),
      "new-accounts": m.overview_balance_bar_new_accounts(),
      "exchange-rate": m.savings_bar_exchange_rate(),
      planned: m.overview_balance_bar_planned(),
    })[kind],
  color: (kind) => COLOR[kind],
  tone: (kind, value) => (value.units < 0 ? "plain" : kind === "income" ? "income" : "transfer"),
};

export function BalanceCard({
  ledger,
  month,
  markers,
  analytics,
  today,
}: {
  ledger: Ledger;
  month: Month;
  markers: readonly ReminderMarker[] | undefined;
  analytics: AnalyticsContext;
  today: string;
}) {
  const { balance } = route.useSearch();
  const navigate = route.useNavigate();
  const period = useMemo(() => monthRange(month), [month]);
  // every transaction: the balance is rebuilt back from today, and an account's first one says
  // whether it is new
  const transactions = useTransactions().data;
  const candidates = ledger.accounts.filter((a) => a.type !== "debt" && !a.archive);
  const ids = useMemo(
    () =>
      new Set(
        balance ?? ledger.accounts.filter((a) => accountGroup(a) === "accounts").map((a) => a.id),
      ),
    [balance, ledger],
  );
  const hidden = useSelector(hiddenGroups.atom, (groups) =>
    ledger.accounts.some((a) => ids.has(a.id) && groups.includes(accountGroup(a))),
  );
  const data = useMemo(
    () =>
      transactions &&
      balanceWaterfall({
        accounts: ledger.accounts,
        transactions,
        markers: markers ?? [],
        ids,
        period,
        today,
        ctx: analytics,
      }),
    [transactions, ledger, markers, ids, period, today, analytics],
  );
  if (!data) return null;

  const pick = (next: string[] | undefined) =>
    void navigate({ search: (prev) => ({ ...prev, balance: next }), replace: true });
  const toggle = (id: string, checked: boolean) =>
    pick(candidates.filter((a) => (a.id === id ? checked : ids.has(a.id))).map((a) => a.id));

  return (
    <WaterfallCard
      data={data}
      steps={STEPS}
      title={m.overview_balance_title()}
      currency={ledger.currencyOf(analytics.rates.base)}
      hidden={hidden}
      action={
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
            {balance ? m.overview_balance_accounts() : m.overview_balance_default()}
            <CaretDownIcon data-icon="inline-end" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem disabled={balance === undefined} onClick={() => pick(undefined)}>
              {m.overview_balance_default()}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            {candidates.map((a) => (
              <DropdownMenuCheckboxItem
                key={a.id}
                checked={ids.has(a.id)}
                closeOnClick={false}
                onCheckedChange={(checked) => toggle(a.id, checked)}
              >
                {a.title}
              </DropdownMenuCheckboxItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      }
    />
  );
}
