import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { Amount } from "#/components/money/amount.tsx";
import { ConvertedAmount } from "#/components/money/converted-amount.tsx";
import { Card, CardAction, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { m } from "#/shared/i18n/messages.js";

import type { Breakdown } from "../-lib/month-summary.ts";

// "Where it came from" and "Where it went" (DESIGN.md, Overview): a ranked list of top-level
// categories, each with a dot in its colour, its share and amount, the long tail folded into one
// line.
export function BreakdownList({
  title,
  breakdown,
  ledger,
  tone,
}: {
  title: string;
  breakdown: Breakdown;
  ledger: Ledger;
  tone: "income" | "plain";
}) {
  const locale = useSelector(localeAtom);
  const main = ledger.currencyOf(ledger.currency);
  const share = (value: number | null) => (value === null ? "" : formatPercent(value, locale));
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardAction>
          <ConvertedAmount total={breakdown.total} currency={main} tone="muted" />
        </CardAction>
      </CardHeader>
      <CardContent>
        {breakdown.rows.length === 0 ? (
          <p className="py-2 text-muted-foreground">{m.overview_nothing()}</p>
        ) : (
          <ol className="flex flex-col">
            {breakdown.rows.map((row) => {
              const color = row.tag ? categoryColor(row.tag, ledger.tagsById) : undefined;
              return (
                <li key={row.tag?.id ?? "none"} className="flex h-11 items-center gap-3 type-body">
                  <span
                    aria-hidden
                    className={cn("size-2.5 shrink-0 rounded-full", !color && "bg-faint")}
                    style={color ? { backgroundColor: color } : undefined}
                  />
                  <span className="min-w-0 flex-1 truncate">
                    {row.tag?.title ?? m.tx_no_category()}
                  </span>
                  <span className="w-14 shrink-0 text-right type-label font-normal text-muted-foreground tabular-nums">
                    {share(row.share)}
                  </span>
                  <Amount
                    value={row.total}
                    currency={main}
                    tone={tone}
                    className="w-36 shrink-0 text-right max-sm:w-28"
                  />
                </li>
              );
            })}
            {breakdown.rest && (
              <li className="flex h-11 items-center gap-3 type-body text-muted-foreground">
                <span aria-hidden className="size-2.5 shrink-0 rounded-full bg-faint" />
                <span className="min-w-0 flex-1 truncate">
                  {m.overview_more_rows({ count: breakdown.rest.count })}
                </span>
                <span className="w-14 shrink-0 text-right type-label font-normal tabular-nums">
                  {share(breakdown.rest.share)}
                </span>
                <Amount
                  value={breakdown.rest.total}
                  currency={main}
                  tone="muted"
                  className="w-36 shrink-0 text-right max-sm:w-28"
                />
              </li>
            )}
          </ol>
        )}
      </CardContent>
    </Card>
  );
}
