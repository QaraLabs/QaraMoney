import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Stat, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatShortDate } from "#/lib/format-date.ts";
import { flowOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { monthEnd, rateNoteOf } from "#/lib/month-end.ts";
import { currentMonth, monthRange } from "#/lib/month.ts";
import { totalConverted } from "#/lib/money.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { useTransactions } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

// Will the money last (DESIGN.md, Plans): what is free at the month's end, what the month has spent so
// far, and what its planned operations still do to the balance. Expenses net refunds, as the Overview's.

export function MonthEndCard({ ledger }: { ledger: Ledger }) {
  const locale = useSelector(localeAtom);
  const month = currentMonth();
  const range = monthRange(month);
  const markers = useReminderMarkers(range).data;
  const transactions = useTransactions(range).data;
  const figures = useMemo(() => {
    if (!markers || !transactions) return null;
    const expenses = transactions.flatMap((t) => {
      const flow = t.deleted ? null : flowOf(t, ledger.accountsById, ledger.tagsById);
      return flow?.side === "expense" ? [flow.amount] : [];
    });
    return {
      end: monthEnd(ledger.accounts, markers, month, ledger.currency, ledger.instruments),
      spent: totalConverted(ledger.currency, expenses, ledger.instruments),
    };
  }, [markers, transactions, month, ledger]);
  if (!figures) return null;
  const { end, spent } = figures;
  const main = ledger.currencyOf(ledger.currency);

  return (
    <Card>
      <CardContent>
        <StatGroup layout="rows">
          <Stat>
            <StatLabel>{m.month_end_free()}</StatLabel>
            <StatValue>
              <ValuedAmount
                value={end.free}
                currency={main}
                rates={rateNoteOf(end.now, end.planned)}
                tone={end.free.units < 0 ? "negative" : "plain"}
                size="headline"
              />
            </StatValue>
          </Stat>
          <Stat>
            <StatLabel>
              {m.month_end_spent_since({ date: formatShortDate(range.from, locale) })}
            </StatLabel>
            <StatValue>
              <ValuedAmount
                value={spent.money}
                currency={main}
                rates={rateNoteOf(spent)}
                size="headline"
              />
            </StatValue>
          </Stat>
          <Stat>
            <StatLabel>{m.month_end_planned()}</StatLabel>
            <StatValue>
              <Amount value={end.planned.money} currency={main} size="headline" signed />
            </StatValue>
          </Stat>
        </StatGroup>
      </CardContent>
    </Card>
  );
}
