import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { Amount } from "#/components/money/amount.tsx";
import type { DayGroup } from "#/lib/day-groups.ts";
import { formatDay } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { CurrencyInfo } from "#/lib/money.ts";

// The heading over a day's transactions in a list: the day ("Today", "Saturday, 31 January") and,
// at its end, what the day spent and earned in the main currency; transfers are in neither.
// 44px, its text on the baseline of the rows' 12px inset.
export function DayHeader({
  group,
  currency,
  className,
  ...props
}: { group: DayGroup; currency: CurrencyInfo } & React.ComponentProps<"div">) {
  const locale = useSelector(localeAtom);
  const spent = group.expenses.money.units !== 0;
  const earned = group.income.money.units !== 0;
  return (
    <div
      data-slot="day-header"
      className={cn("flex h-11 items-end justify-between gap-3 px-3 pb-2", className)}
      {...props}
    >
      <h3 className="truncate type-label text-muted-foreground">{formatDay(group.date, locale)}</h3>
      <span className="flex shrink-0 items-center gap-1.5 type-label font-normal text-muted-foreground">
        {spent && (
          <Amount value={group.expenses.money} currency={currency} tone="muted" size="label" />
        )}
        {spent && earned && " · "}
        {earned && (
          <Amount value={group.income.money} currency={currency} tone="income" size="label" />
        )}
      </span>
    </div>
  );
}
