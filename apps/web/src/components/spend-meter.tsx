import { cn } from "cn";

// How much of the income the month spent, as one bar split in two (DESIGN.md, Overview). The bar
// is the income: the part spent in plain ink, as expenses are everywhere, and the part kept in
// the income colour. A month that spent more than came in turns it around: the bar is the
// expenses, in ink up to the income and in the negative colour past it.

/** Where spending reads as moderate and as high, as parts of the income. */
const MODERATE = 0.5;
const HIGH = 0.8;

type SpendLevel = "low" | "moderate" | "high" | "over";

/** The word for a share of income spent; `over` is more than came in. */
function spendLevel(share: number): SpendLevel {
  if (share > 1) return "over";
  if (share >= HIGH) return "high";
  return share >= MODERATE ? "moderate" : "low";
}

function SpendMeter({
  value,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  /** Expenses as a part of income: 0.7 is 70%. Null when nothing came in: an empty track. */
  value: number | null;
}) {
  const share = value === null ? null : Math.max(value, 0);
  // the ink part of the bar; the rest is what was kept, or what was spent past the income
  const ink = share === null ? 0 : share > 1 ? 1 / share : share;
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(Math.min(share ?? 0, 1) * 100)}
      data-slot="spend-meter"
      className={cn("flex h-1.5 gap-0.5", className)}
      {...props}
    >
      {ink > 0 && (
        <div className="min-w-1.5 rounded-full bg-foreground" style={{ flexGrow: ink }} />
      )}
      {ink < 1 && (
        <div
          className={cn(
            "min-w-1.5 rounded-full",
            share === null ? "bg-outline" : share > 1 ? "bg-negative" : "bg-income",
          )}
          style={{ flexGrow: 1 - ink }}
        />
      )}
    </div>
  );
}

export { SpendMeter, spendLevel, type SpendLevel };
