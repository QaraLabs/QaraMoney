import { IconContext } from "@phosphor-icons/react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// A 40px round chip (32px at `size="sm"`): a 16% fill of its colour under the icon in the full colour (DESIGN.md,
// Color). A category brings its own colour from ZenMoney at runtime (`color`); a money meaning
// uses a tone. The row beside it is never coloured.

const iconChipVariants = cva(
  "inline-flex shrink-0 items-center justify-center rounded-full [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      size: {
        default: "size-chip [&_svg:not([class*='size-'])]:size-5",
        sm: "size-chip-sm [&_svg:not([class*='size-'])]:size-[18px]",
      },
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
    defaultVariants: { tone: "neutral", size: "default" },
  },
);

interface IconChipProps
  extends React.ComponentProps<"span">, Omit<VariantProps<typeof iconChipVariants>, "tone"> {
  /** A category colour (any CSS colour). Takes precedence over `tone`. */
  color?: string;
  tone?: Exclude<VariantProps<typeof iconChipVariants>["tone"], "category">;
}

// Icons in a tinted chip are drawn filled: a thin outline goes wiry on a coloured ground.
const filled = { weight: "fill" } as const;

function IconChip({ color, tone, size, className, style, children, ...props }: IconChipProps) {
  // The one runtime value: the category's colour.
  const chipStyle: React.CSSProperties & { "--chip"?: string } = { ...style, "--chip": color };
  return (
    <span
      data-slot="icon-chip"
      aria-hidden
      className={cn(iconChipVariants({ tone: color ? "category" : tone, size }), className)}
      style={chipStyle}
      {...props}
    >
      <IconContext.Provider value={filled}>{children}</IconContext.Provider>
    </span>
  );
}

export { IconChip, iconChipVariants };
export type { IconChipProps };
