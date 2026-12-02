import { Toggle as TogglePrimitive } from "@base-ui/react/toggle";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "cn";

// QaraMoney: the label is muted at rest and full ink when pressed; pressed is the raised surface
// (DESIGN.md: selection uses surface-raised). Heights follow the size ladder: 36px default,
// 28px sm. `segmented` is the item inside a segmented ToggleGroup.
const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1.5 rounded-lg whitespace-nowrap text-muted-foreground transition-colors duration-80 outline-none hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50 data-pressed:bg-surface-raised data-pressed:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline: "border border-border bg-transparent",
        segmented: "rounded-md data-pressed:hover:bg-surface-raised",
      },
      size: {
        default:
          "h-9 min-w-9 px-3 type-body has-data-[icon=inline-end]:pr-2.5 has-data-[icon=inline-start]:pl-2.5",
        sm: "h-7 min-w-7 px-2.5 type-label has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2 [&_svg:not([class*='size-'])]:size-3.5",
        // QaraMoney: a square icon toggle at the compact control height, like Button's
        // `icon-compact` beside it (the Savings eye next to a group's chevron).
        "icon-sm": "size-7 min-w-7 px-0 [&_svg:not([class*='size-'])]:size-3.5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  );
}

export { Toggle, toggleVariants };
