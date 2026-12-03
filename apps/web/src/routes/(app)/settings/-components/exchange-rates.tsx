import { ArrowSquareOutIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { formatDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { quoteAtRate } from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import { quoteAt } from "#/lib/rates.ts";
import { useRateTable } from "#/shared/api/rates/queries.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

const RATES_SOURCE = "https://frankfurter.dev";

// The rates the app values with (Settings): one line per source, then a row per currency the
// accounts or transactions use other than the main one, with its latest rate into the main currency
// from Frankfurter and that rate's date. A currency Frankfurter has no rate for shows ZenMoney's
// current one, marked. The numbers come from the same rate table as Savings and Trends (`quoteAt`).
export function ExchangeRates() {
  const state = useLedger();
  const ledger = state.status === "ready" ? state.ledger : null;
  const main = ledger?.instruments.get(ledger.currency);
  if (!ledger || !main) return null;
  return <RatesCard ledger={ledger} main={main} />;
}

function RatesCard({ ledger, main: base }: { ledger: Ledger; main: Instrument }) {
  const transactions = useTransactions().data;
  const locale = useSelector(localeAtom);
  const today = isoDate(new Date());
  const { table } = useRateTable({ ledger, base, first: today, last: today, today });

  const used = useMemo(() => {
    const ids = new Set<number>();
    for (const a of ledger.accountsById.values()) ids.add(a.instrument);
    for (const t of transactions ?? []) ids.add(t.incomeInstrument).add(t.outcomeInstrument);
    ids.delete(ledger.currency);
    return [...ids]
      .flatMap((id) => {
        const instrument = ledger.instruments.get(id);
        return instrument ? [instrument] : [];
      })
      .sort((a, b) => a.shortTitle.localeCompare(b.shortTitle));
  }, [ledger, transactions]);

  const main = ledger.currencyOf(ledger.currency);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.settings_rates()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-1 type-label font-normal text-muted-foreground">
          <p>{m.settings_rates_current()}</p>
          <p>
            {m.settings_rates_history()}{" "}
            <a
              href={RATES_SOURCE}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-md text-foreground underline-offset-4 hover:underline"
            >
              {m.settings_rates_source()}
              <ArrowSquareOutIcon aria-hidden className="size-3.5" />
            </a>
          </p>
          <p>{m.settings_rates_list()}</p>
        </div>
        {used.length === 0 ? (
          <p className="text-muted-foreground">
            {m.settings_rates_none({ currency: main.shortTitle })}
          </p>
        ) : (
          <ul className="flex flex-col">
            {used.map((instrument) => {
              const rate = quoteAt(table, instrument.id, today);
              const quote = quoteAtRate(instrument.id, ledger.currency, rate.rate);
              return (
                <li
                  key={instrument.id}
                  className="flex min-h-row-compact items-center gap-4 border-b border-border last:border-0"
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="type-body">
                      <Amount value={quote.quantity} currency={instrument} /> ={" "}
                      <Amount value={quote.value} currency={main} />
                    </span>
                    <span className="truncate type-label font-normal text-muted-foreground">
                      {instrument.title}
                    </span>
                  </div>
                  {rate.rateDate !== null && (
                    <span className="shrink-0 text-right type-label font-normal text-muted-foreground tabular-nums">
                      {formatDate(rate.rateDate, locale)}
                      {rate.source === "current" && <> · {m.settings_rates_zenmoney()}</>}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
