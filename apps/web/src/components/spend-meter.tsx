import { cn } from "cn";

// How much of the income the month spent, as a field of a hundred dots, one per percent
// (DESIGN.md, Overview). The dots fill column by column from the left, and the field is the scale:
// its first half is the income colour, the next stretch the caution colour and the end the
// negative one, so the colour the fill reaches says how the month is going before the number is
// read. Spending past the income fills the field and stops there.

/** Where the caution stretch and the negative stretch begin, as parts of the income. */
const MODERATE = 0.5;
const HIGH = 0.8;

type SpendLevel = "low" | "moderate" | "high" | "over";

/** The stretch of the scale a share of income falls in; `over` is more than came in. */
function spendLevel(share: number): SpendLevel {
  if (share > 1) return "over";
  if (share >= HIGH) return "high";
  return share >= MODERATE ? "moderate" : "low";
}

const DOTS = Array.from({ length: 100 }, (_, dot) => dot);

function SpendMeter({
  value,
  className,
  ...props
}: Omit<React.ComponentProps<"div">, "children"> & {
  /** Expenses as a part of income: 0.7 is 70%. Null when nothing came in: an empty field. */
  value: number | null;
}) {
  const filled = Math.round(Math.min(Math.max(value ?? 0, 0), 1) * 100);
  return (
    <div
      role="meter"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={filled}
      data-slot="spend-meter"
      // four rows of twenty-five; capped, so a wide card does not blow the dots up
      className={cn(
        "grid w-full max-w-56 grid-flow-col grid-cols-[repeat(25,1fr)] grid-rows-4 gap-[3px]",
        className,
      )}
      {...props}
    >
      {DOTS.map((dot) => (
        <span
          key={dot}
          className={cn(
            "aspect-square rounded-full",
            dot >= filled
              ? "bg-outline"
              : dot < MODERATE * 100
                ? "bg-income"
                : dot < HIGH * 100
                  ? "bg-caution"
                  : "bg-negative",
          )}
        />
      ))}
    </div>
  );
}

export { SpendMeter, spendLevel, type SpendLevel };
