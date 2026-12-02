import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A 28px round chip: a 16% fill of its colour under the icon in the full colour (DESIGN.md,
// Color). A category brings its own colour from ZenMoney at runtime (`color`); a money meaning
// uses a tone. The row beside it is never coloured.

const iconChipVariants = cva(
  "inline-flex size-7 shrink-0 items-center justify-center rounded-full [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      tone: {
        neutral: "bg-surface-raised text-muted-foreground",
        income: "bg-income/16 text-income",
        negative: "bg-negative/16 text-negative",
        savings: "bg-savings/16 text-savings",
        transfer: "bg-transfer/16 text-transfer",
        // Reads `--chip`, set from the `color` prop.
        category: "bg-[color-mix(in_oklab,var(--chip)_16%,transparent)] text-(--chip)",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

interface IconChipProps
  extends React.ComponentProps<"span">, Omit<VariantProps<typeof iconChipVariants>, "tone"> {
  /** A category colour (any CSS colour). Takes precedence over `tone`. */
  color?: string;
  tone?: Exclude<VariantProps<typeof iconChipVariants>["tone"], "category">;
}

function IconChip({ color, tone, className, style, ...props }: IconChipProps) {
  // The one runtime value: the category's colour.
  const chipStyle: React.CSSProperties & { "--chip"?: string } = { ...style, "--chip": color };
  return (
    <span
      data-slot="icon-chip"
      aria-hidden
      className={cn(iconChipVariants({ tone: color ? "category" : tone }), className)}
      style={chipStyle}
      {...props}
    />
  );
}

export { IconChip, iconChipVariants };
export type { IconChipProps };
