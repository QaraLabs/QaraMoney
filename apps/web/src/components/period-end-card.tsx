import { useSelector } from "@tanstack/react-store";

import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Stat, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Card, CardContent } from "#/components/ui/card.tsx";
import { usePeriodEnd } from "#/hooks/use-period-end.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatShortDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo, Money } from "#/lib/money.ts";
import type { RateNote } from "#/lib/rates.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { m } from "#/shared/i18n/messages.js";

// Will the money last (DESIGN.md, Plans): what the period has spent since it started, what its
// planned operations still do to the balance, signed, and what is free at its end, red when
// negative. Plans' Budget and the Overview show it for the period running now.

/** The card for the period running now, once its data is there. */
export function PeriodEnd({ ledger, base }: { ledger: Ledger; base: Instrument }) {
  const figures = usePeriodEnd(ledger, base);
  if (!figures) return null;
  const { period, spent, end } = figures;
  return (
    <PeriodEndCard
      from={period.from}
      spent={spent.total}
      spentRates={spent.rates}
      planned={end.planned.money}
      free={end.free}
      freeRates={end.rates}
      currency={ledger.currencyOf(ledger.currency)}
    />
  );
}

export function PeriodEndCard({
  from,
  spent,
  spentRates,
  planned,
  free,
  freeRates,
  currency,
}: {
  /** The period's first day, 'YYYY-MM-DD'. */
  from: string;
  spent: Money;
  spentRates: RateNote;
  planned: Money;
  free: Money;
  freeRates: RateNote;
  currency: CurrencyInfo;
}) {
  const locale = useSelector(localeAtom);
  return (
    <Card>
      <CardContent>
        <StatGroup layout="rows">
          <Stat>
            <StatLabel>
              {m.period_end_spent_since({ date: formatShortDate(from, locale) })}
            </StatLabel>
            <StatValue>
              <ValuedAmount value={spent} currency={currency} rates={spentRates} size="headline" />
            </StatValue>
          </Stat>
          <Stat>
            <StatLabel>{m.period_end_planned()}</StatLabel>
            <StatValue>
              <Amount value={planned} currency={currency} size="headline" signed />
            </StatValue>
          </Stat>
          <Stat>
            <StatLabel>{m.period_end_free()}</StatLabel>
            <StatValue>
              <ValuedAmount
                value={free}
                currency={currency}
                rates={freeRates}
                tone={free.units < 0 ? "negative" : "plain"}
                size="headline"
              />
            </StatValue>
          </Stat>
        </StatGroup>
      </CardContent>
    </Card>
  );
}
