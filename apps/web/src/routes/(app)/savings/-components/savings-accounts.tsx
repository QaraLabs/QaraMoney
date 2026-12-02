import { PencilSimpleIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { money as paint } from "#/components/charts/chart-theme.ts";
import { Sparkline } from "#/components/charts/sparkline.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Checkbox } from "#/components/ui/checkbox.tsx";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import { Field, FieldLabel } from "#/components/ui/field.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { savingsSet } from "#/lib/device-preferences.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SavingsAccountRow } from "../-lib/savings.ts";

// Accounts (DESIGN.md, Savings 5): one row per savings account with its native balance, its value
// in the display currency, its share of the total, its change over the period and its trend. The
// table scrolls sideways inside its card on a narrow screen rather than squeezing the figures.

export function SavingsAccounts({
  rows,
  ledger,
  currency,
  periodLabel,
  hidden,
  onEdit,
}: {
  rows: readonly SavingsAccountRow[];
  ledger: Ledger;
  currency: CurrencyInfo;
  periodLabel: string;
  hidden: boolean;
  onEdit: () => void;
}) {
  const locale = useSelector(localeAtom);
  const currencies = new Set(rows.map((r) => r.account.instrument)).size;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.savings_accounts()}</CardTitle>
        <CardAction className="flex items-center gap-3">
          <span className="type-label font-normal text-muted-foreground max-sm:hidden">
            {m.savings_accounts_count({ accounts: rows.length, currencies })}
          </span>
          <Button variant="ghost" size="sm" className="-my-1.5 -mr-3.5" onClick={onEdit}>
            <PencilSimpleIcon data-icon="inline-start" />
            {m.savings_set_edit()}
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="relative overflow-x-auto px-3">
        <table className="w-full min-w-[46rem] border-separate border-spacing-0 type-body">
          <thead>
            <tr className="type-label text-muted-foreground *:h-10 *:px-3 *:font-normal">
              <th className="text-left">{m.savings_col_account()}</th>
              <th className="text-right">{m.savings_col_balance()}</th>
              <th className="text-right">{m.savings_col_in({ currency: currency.shortTitle })}</th>
              <th className="text-left">{m.savings_col_share()}</th>
              <th className="text-right">{m.savings_col_change({ period: periodLabel })}</th>
              <th className="text-left">
                <span className="sr-only">{m.savings_col_trend()}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const share = row.share ?? 0;
              return (
                <tr key={row.account.id} className="*:h-row *:px-3 *:align-middle">
                  <td className="rounded-l-xl">
                    <div className="flex min-w-0 items-center gap-3">
                      <AccountGlyph type={row.account.type} savings />
                      <div className="flex min-w-0 flex-col">
                        <span className="truncate">{row.account.title}</span>
                        <span className="truncate type-label font-normal text-muted-foreground">
                          {[
                            ledger.currencyOf(row.account.instrument).shortTitle,
                            row.account.percent
                              ? formatPercent(row.account.percent / 100, locale)
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </div>
                    </div>
                  </td>
                  <td className="text-right">
                    <Amount
                      value={row.native}
                      currency={ledger.currencyOf(row.native.instrument)}
                      hidden={hidden}
                    />
                  </td>
                  <td className="text-right">
                    <ValuedAmount
                      value={row.value}
                      rates={row.rates}
                      currency={currency}
                      tone="muted"
                      hidden={hidden}
                    />
                  </td>
                  <td>
                    <div className="flex items-center gap-3">
                      <span
                        aria-hidden
                        className="h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-muted"
                      >
                        <span
                          className="block h-full rounded-full bg-savings"
                          style={{ width: `${Math.max(0, Math.min(1, share)) * 100}%` }}
                        />
                      </span>
                      <span className="w-10 type-label font-normal text-muted-foreground tabular-nums">
                        {row.share === null ? "" : formatPercent(row.share, locale)}
                      </span>
                    </div>
                  </td>
                  <td className="text-right">
                    <Amount
                      value={row.change}
                      currency={currency}
                      tone={row.change.units < 0 ? "negative" : "savings"}
                      signed
                      hidden={hidden}
                    />
                  </td>
                  <td className="rounded-r-xl">
                    <Sparkline
                      values={row.sparkline}
                      color={paint.savings}
                      className="ml-auto w-28"
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

// Which accounts count as savings, kept on this device. Unchanged, the set is every account marked
// as savings and every deposit; "Use the default" goes back to that.
export function SavingsSetDialog({
  open,
  onOpenChange,
  ledger,
  savingsIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  ledger: Ledger;
  savingsIds: ReadonlySet<string>;
}) {
  const chosen = useSelector(savingsSet.atom);
  const candidates = ledger.accounts.filter((a) => a.type !== "debt");
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(savingsIds);
    if (checked) next.add(id);
    else next.delete(id);
    savingsSet.set([...next]);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{m.savings_set_title()}</DialogTitle>
        </DialogHeader>
        <div className="-mx-3 flex max-h-[60vh] flex-col overflow-y-auto">
          {candidates.map((account) => (
            <Field key={account.id} orientation="horizontal" className="rounded-xl px-3 py-2">
              <Checkbox
                id={`savings-${account.id}`}
                checked={savingsIds.has(account.id)}
                onCheckedChange={(checked) => toggle(account.id, checked)}
              />
              <FieldLabel htmlFor={`savings-${account.id}`} className="flex-1 font-normal">
                <AccountGlyph type={account.type} savings={account.savings === true} />
                <span className="flex-1 truncate">{account.title}</span>
                <span className="type-label font-normal text-muted-foreground">
                  {ledger.currencyOf(account.instrument).shortTitle}
                </span>
              </FieldLabel>
            </Field>
          ))}
        </div>
        <DialogFooter>
          <Button variant="ghost" disabled={chosen === null} onClick={() => savingsSet.set(null)}>
            {m.savings_set_default()}
          </Button>
          <Button onClick={() => onOpenChange(false)}>{m.savings_set_done()}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
