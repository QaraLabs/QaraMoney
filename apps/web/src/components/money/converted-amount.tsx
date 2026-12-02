import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";

import { Tooltip } from "#/components/ui/tooltip.tsx";
import { formatDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { ConvertedTotal } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import { Amount, type AmountProps } from "./amount.tsx";

// A total converted to the main currency (DESIGN.md, Principles 1): an exact figure, and on hover
// or focus the date of the rates it used. A total that converted nothing is a plain Amount.

interface ConvertedAmountProps extends Omit<AmountProps, "value"> {
  total: ConvertedTotal;
}

function ConvertedAmount({ total, ...props }: ConvertedAmountProps) {
  const locale = useSelector(localeAtom);
  if (total.rateDate === null || props.hidden) return <Amount value={total.money} {...props} />;
  return (
    <Tooltip
      content={m.converted_at({
        currency: props.currency.shortTitle,
        date: formatDate(total.rateDate, locale),
      })}
    >
      <Amount
        {...props}
        value={total.money}
        tabIndex={0}
        className={cn(
          "rounded-md outline-none focus-visible:ring-1 focus-visible:ring-ring",
          props.className,
        )}
      />
    </Tooltip>
  );
}

export { ConvertedAmount };
