import { useSelector } from "@tanstack/react-store";

import { lineOf } from "#/components/breakdown/items.ts";
import { LineChip } from "#/components/breakdown/line-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { BreakdownGroup, MonthBreakdown } from "#/lib/breakdown.ts";
import { formatComparedMonth } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { ratio } from "#/lib/money.ts";
import { shiftMonth } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

// What changed (DESIGN.md, Breakdown): the lines that grew and fell most against the month before,
// side by side. Each row is the line's chip and name over a bar as long as its change, against the
// largest change on either side, and the change in its money colour: green where it is good news
// (less spending, more income), plain ink where it is not. A side with nothing says so.

export function MonthChanges({
  breakdown: b,
  ledger,
}: {
  breakdown: MonthBreakdown;
  ledger: Ledger;
}) {
  const locale = useSelector(localeAtom);
  const largest = [...b.grew, ...b.fell].reduce(
    (most, g) => (Math.abs(g.delta.units) > Math.abs(most.units) ? g.delta : most),
    { units: 0, instrument: b.total.instrument },
  );
  const sides = [
    { heading: m.analytics_grew(), groups: b.grew, empty: m.analytics_nothing_grew() },
    { heading: m.analytics_fell(), groups: b.fell, empty: m.analytics_nothing_fell() },
  ];

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {m.analytics_changed_since({
            month: formatComparedMonth(shiftMonth(b.month, -1), locale),
          })}
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-x-6 gap-y-4 @2xl:grid-cols-2">
        {sides.map((side) => (
          <section key={side.heading} className="flex min-w-0 flex-col gap-1">
            <div className="type-label font-normal text-muted-foreground">{side.heading}</div>
            {/* side by side, each keeps room for the five it can list, so a month with fewer
                changes is as tall as any and the largest transactions beside it stay put */}
            <div className="@2xl:min-h-[calc(var(--spacing-row-compact)*5)]">
              {side.groups.length === 0 ? (
                <p className="flex min-h-row-compact items-center type-body text-faint">
                  {side.empty}
                </p>
              ) : (
                <ul className="-mx-3 flex flex-col">
                  {side.groups.map((g) => (
                    <li key={g.key}>
                      <Change group={g} breakdown={b} ledger={ledger} largest={largest.units} />
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        ))}
      </CardContent>
    </Card>
  );
}

function Change({
  group: g,
  breakdown: b,
  ledger,
  largest,
}: {
  group: BreakdownGroup;
  breakdown: MonthBreakdown;
  ledger: Ledger;
  /** The largest change on either side, in units: the full bar. */
  largest: number;
}) {
  const line = lineOf(b, g, ledger);
  // more spending is not good news; more income is
  const good = b.kind === "income" ? g.delta.units > 0 : g.delta.units < 0;
  const share = Math.abs(ratio(g.delta, { ...g.delta, units: largest }) ?? 0);
  return (
    <Row density="compact">
      <LineChip slice={line} color={line.color} ledger={ledger} />
      <RowContent className="gap-1.5">
        <RowTitle>{line.label}</RowTitle>
        <div
          aria-hidden
          className={good ? "h-1 rounded-full bg-income" : "h-1 rounded-full bg-chart-3"}
          // a sliver for the smallest, so every row has a bar
          style={{ width: `${Math.max(share * 100, 2)}%` }}
        />
      </RowContent>
      <RowTrailing>
        <Amount
          value={g.delta}
          currency={ledger.currencyOf(g.delta.instrument)}
          tone={good ? "income" : "plain"}
          signed
        />
      </RowTrailing>
    </Row>
  );
}
