import { XIcon } from "@phosphor-icons/react";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { m } from "#/shared/i18n/messages.js";

// A removable filter above a list (DESIGN.md, Chip filter): a pill on the raised surface, one
// control tall (`h-control`) like the controls beside it. A leading 32px icon chip (a category's)
// sits 4px in, as the remove button does at the end.
// Each chip stands for one URL search param; removing it is the caller's navigation.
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
        "inline-flex h-control max-w-full min-w-0 items-center gap-1 rounded-4xl bg-muted px-4 type-label text-foreground has-data-[slot=filter-chip-remove]:pr-1 has-[>[data-slot=icon-chip]:first-child]:pl-1",
        className,
      )}
      {...props}
    />
  );
}

function FilterChipLabel({ className, ...props }: React.ComponentProps<"span">) {
  return <span data-slot="filter-chip-label" className={cn("truncate", className)} {...props} />;
}

// A round ghost button at the chip's end, named for screen readers. Pass an `aria-label` that
// names the filter when several chips sit together.
function FilterChipRemove({
  "aria-label": ariaLabel,
  ...props
}: Omit<React.ComponentProps<typeof Button>, "children" | "variant" | "size">) {
  return (
    <Button
      data-slot="filter-chip-remove"
      variant="ghost"
      size="icon-xs"
      aria-label={ariaLabel ?? m.filter_remove()}
      {...props}
    >
      <XIcon />
    </Button>
  );
}

export { FilterChip, FilterChipLabel, FilterChipRemove };
