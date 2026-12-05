import { Link } from "@tanstack/react-router";

import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { LargestTransaction } from "#/lib/breakdown.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// The year's largest expenses (DESIGN.md, Year in review), largest first, each opening in
// Transactions over the year's days. Refunds are not purchases and are left out.

export function LargestPurchases({
  largest,
  transactionsById,
  ledger,
  period,
}: {
  largest: readonly LargestTransaction[];
  transactionsById: ReadonlyMap<string, Transaction>;
  ledger: Ledger;
  /** The year's days, as Transactions takes them. */
  period: { from: string; to: string };
}) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{m.review_largest()}</CardTitle>
      </CardHeader>
      <CardContent>
        {largest.length === 0 ? (
          <p className="text-muted-foreground">{m.review_nothing_spent()}</p>
        ) : (
          <ul className="-mx-3 flex flex-col">
            {largest.map((l) => {
              const t = transactionsById.get(l.id);
              return (
                t && (
                  <li key={l.id}>
                    <TransactionRow
                      transaction={t}
                      ledger={ledger}
                      render={<Link to="/transactions" search={{ ...period, open: l.id }} />}
                    />
                  </li>
                )
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
