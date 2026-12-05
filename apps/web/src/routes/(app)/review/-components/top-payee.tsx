import { Link } from "@tanstack/react-router";

import { MerchantGlyph } from "#/components/merchant-glyph.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Stat, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMerchantUsage } from "#/hooks/use-merchant-usage.ts";
import { websiteDomain } from "#/lib/merchant-usage.ts";
import { quoteValue } from "#/lib/transaction-query.ts";
import { m } from "#/shared/i18n/messages.js";

import type { TopPayee } from "../-lib/review.ts";

// The payee the year spent most at (DESIGN.md, Year in review): its logo and name, what went
// there, how many purchases that was and the average one, and a way to its transactions.

export function TopPayeeCard({
  payee,
  ledger,
  period,
}: {
  payee: TopPayee | null;
  ledger: Ledger;
  /** The year's days, as Transactions takes them. */
  period: { from: string; to: string };
}) {
  const { usage } = useMerchantUsage(ledger);
  const currency = ledger.currencyOf(ledger.currency);
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.review_top_payee()}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {payee === null ? (
          <p className="text-muted-foreground">{m.review_no_payee()}</p>
        ) : (
          <>
            <div className="flex min-w-0 items-center gap-3">
              <MerchantGlyph
                domain={
                  (payee.merchant === null ? undefined : usage.get(payee.merchant)?.domain) ??
                  websiteDomain(payee.payee)
                }
              />
              <span className="truncate type-title">{payee.payee}</span>
            </div>
            <StatGroup layout="rows">
              <Stat>
                <StatLabel>{m.review_top_payee_spent()}</StatLabel>
                <StatValue>
                  <Amount value={payee.total} currency={currency} size="title" />
                </StatValue>
              </Stat>
              <Stat>
                <StatLabel>{m.review_purchases()}</StatLabel>
                <StatValue className="type-title tabular-nums">{payee.purchases}</StatValue>
              </Stat>
              {payee.average && (
                <Stat>
                  <StatLabel>{m.review_average_receipt()}</StatLabel>
                  <StatValue>
                    <Amount value={payee.average} currency={currency} size="title" />
                  </StatValue>
                </Stat>
              )}
            </StatGroup>
            <Button
              variant="secondary"
              size="sm"
              className="self-start"
              nativeButton={false}
              render={
                <Link
                  to="/transactions"
                  search={{ ...period, q: `type:expense payee:${quoteValue(payee.payee)}` }}
                />
              }
            >
              {m.review_payee_transactions()}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
