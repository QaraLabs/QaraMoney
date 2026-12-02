import { cn } from "cn";
import { XIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { m } from "#/shared/i18n/messages.js";

// A removable filter above a list (DESIGN.md, Chip filter). Each chip stands for one URL search
// param; removing it is the caller's navigation.
//
//   <FilterChip>
//     <FilterChipLabel>December 2026</FilterChipLabel>
//     <FilterChipRemove onClick={() => navigate({ search: … })} />
//   </FilterChip>

function FilterChip({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="filter-chip"
      className={cn(
        // The 8px corners of the controls, so the remove button's hover wash fits the chip's end.
        "inline-flex h-7 max-w-full min-w-0 items-center rounded-lg bg-surface-raised px-3 type-label text-foreground has-data-[slot=filter-chip-remove]:pr-0",
        className,
      )}
      {...props}
    />
  );
}

function FilterChipLabel({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="filter-chip-label" className={cn("truncate", className)} {...props} />;
}

// A ghost icon button at the chip's end, named for screen readers. Pass an `aria-label` that names
// the filter when several chips sit together.
function FilterChipRemove({
  "aria-label": ariaLabel,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "variant" | "size">) {
  return (
    <Button
      data-slot="filter-chip-remove"
      variant="ghost"
      size="icon-compact"
      aria-label={ariaLabel ?? m.filter_remove()}
      {...props}
    >
      <XIcon />
    </Button>
  );
}

export { FilterChip, FilterChipLabel, FilterChipRemove };
