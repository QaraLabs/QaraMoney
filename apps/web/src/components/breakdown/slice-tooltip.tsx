import { useSelector } from "@tanstack/react-store";

import { ChartSwatch } from "#/components/charts/chart-swatch.tsx";
import {
  ChartTooltip,
  ChartTooltipLabel,
  ChartTooltipNote,
  ChartTooltipRow,
  ChartTooltipTitle,
} from "#/components/charts/chart-tooltip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { formatPercent } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { BreakdownSlice, BreakdownSubcategory } from "./items.ts";

// The hover readout of one line in Tiles and Bubbles: its name, amount and share of the month, and
// for a subcategory its share of its category.
export function SliceTooltip({
  slice,
  currency,
  tone,
}: {
  slice: BreakdownSlice | BreakdownSubcategory;
  currency: CurrencyInfo;
  tone: "income" | "plain";
}) {
  const locale = useSelector(localeAtom);
  return (
    <ChartTooltip>
      <ChartTooltipTitle>{slice.label}</ChartTooltipTitle>
      <ChartTooltipRow>
        <ChartSwatch color={slice.color} shape="block" />
        <ChartTooltipLabel>
          {slice.share === null
            ? m.breakdown_amount()
            : m.breakdown_share({ share: formatPercent(slice.share, locale) })}
        </ChartTooltipLabel>
        <Amount value={slice.total} currency={currency} tone={tone} size="label" />
      </ChartTooltipRow>
      {"shareOfParent" in slice && slice.shareOfParent !== null && (
        <ChartTooltipNote>
          {m.breakdown_share_of_parent({
            share: formatPercent(slice.shareOfParent, locale),
            category: slice.parentLabel,
          })}
        </ChartTooltipNote>
      )}
    </ChartTooltip>
  );
}
