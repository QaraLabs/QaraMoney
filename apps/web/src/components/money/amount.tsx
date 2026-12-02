import { useSelector } from "@tanstack/react-store";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

import { localeAtom } from "#/lib/locale.ts";
import { formatMoneyParts, type CurrencyInfo, type Money } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

// An amount as DESIGN.md sets it (Amounts): tabular numerals, the minor units in the faint ink,
// and colour only where money changes meaning. Formatting is `formatMoneyParts`; nothing here
// computes. Amounts never animate.

const amountVariants = cva("inline-block whitespace-nowrap tabular-nums", {
  variants: {
    // Expenses are plain ink; income gets a leading + in green; a negative balance its U+2212
    // minus in red; savings gold; a transfer between own accounts blue; a secondary figure muted.
    tone: {
      plain: "text-foreground",
      income: "text-income",
      negative: "text-negative",
      savings: "text-savings",
      transfer: "text-transfer",
      // A secondary figure beside the main one: a converted amount, a total in a header.
      muted: "text-muted-foreground",
    },
    size: {
      label: "type-label",
      body: "type-body",
      title: "type-title",
      display: "type-display",
    },
  },
  defaultVariants: { tone: "plain", size: "body" },
});

interface AmountProps
  extends Omit<React.ComponentProps<"span">, "children">, VariantProps<typeof amountVariants> {
  value: Money;
  currency: CurrencyInfo;
  /** Lists hide the minor units of whole amounts above 10 000. */
  hideWholeMinor?: boolean;
  /** Replaces the digits with dots, as when the reader hides their savings. The currency stays. */
  hidden?: boolean;
}

function Amount({
  value,
  currency,
  tone,
  size,
  hideWholeMinor,
  hidden = false,
  className,
  ...props
}: AmountProps) {
  // Subscribed, so a language switch re-renders the amount in the new locale's separators.
  const locale = useSelector(localeAtom);
  const parts = formatMoneyParts(value, currency, locale, {
    sign: tone === "income" ? "always" : "negative",
    hideWholeMinor,
  });

  if (hidden) {
    // A fixed run of dots, so a hidden amount gives away neither its size nor its sign.
    return (
      <span
        data-slot="amount"
        data-hidden=""
        className={cn(amountVariants({ tone, size }), className)}
        {...props}
      >
        <span className="sr-only">{m.amount_hidden()}</span>
        <span aria-hidden>
          {parts.prefix}••••{parts.suffix}
        </span>
      </span>
    );
  }

  return (
    <span data-slot="amount" className={cn(amountVariants({ tone, size }), className)} {...props}>
      {parts.sign}
      {parts.prefix}
      {parts.integer}
      {parts.fraction && <span className="text-faint">{parts.fraction}</span>}
      {parts.suffix}
    </span>
  );
}

export { Amount, amountVariants };
export type { AmountProps };
