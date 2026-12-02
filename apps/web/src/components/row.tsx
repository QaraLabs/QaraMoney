import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";

// A list row (DESIGN.md, Row): 56px, a 40px icon chip, a title over a muted second line, and the
// amount on the right; `density="compact"` is the 48px row with a 32px chip, for the accounts
// panel and ranked lists. Used for transactions, accounts and movements. Hover is the wash; the
// selected row takes the `selected` fill. Both run the full width of the list, 12px corners. A row that does something renders
// as that element through `render` (a router link, a button), so it is keyboard-reachable with
// the shared focus ring, drawn only for keyboard focus. Navigation stays at the call site.
//
//   <Row selected render={<Link to="…" />}>
//     <IconChip color={category.color}><HouseIcon /></IconChip>
//     <RowContent>
//       <RowTitle>Household</RowTitle>
//       <RowDescription>Kaspi Gold · Leroy Merlin</RowDescription>
//     </RowContent>
//     <RowTrailing><Amount … /></RowTrailing>
//   </Row>

interface RowProps extends useRender.ComponentProps<"div"> {
  selected?: boolean;
  density?: "default" | "compact";
}

function Row({ selected = false, density = "default", render, className, ...props }: RowProps) {
  const dataAttributes = {
    "data-slot": "row",
    "data-density": density,
    "data-selected": selected || undefined,
  };
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        ...dataAttributes,
        className: cn(
          "group/row flex min-h-row w-full min-w-0 items-center gap-4 rounded-xl px-3 py-2 text-left type-body text-foreground outline-none data-[density=compact]:min-h-row-compact data-[density=compact]:gap-3 data-[density=compact]:py-1.5",
          // Only an interactive row reacts to the pointer. The wash is lighter than the
          // selected fill, so hover never reads as more selected than the selection.
          "[&:is(a,button)]:cursor-pointer [&:is(a,button)]:transition-colors [&:is(a,button)]:duration-100 [&:is(a,button)]:hover:bg-accent",
          "data-selected:bg-selected data-selected:hover:bg-selected",
          className,
        ),
      },
      props,
    ),
  });
}

function RowContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-content"
      className={cn("flex min-w-0 flex-1 flex-col", className)}
      {...props}
    />
  );
}

function RowTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-title"
      className={cn("truncate type-body text-foreground", className)}
      {...props}
    />
  );
}

function RowDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-description"
      className={cn("truncate type-label font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}

// The right edge, right-aligned: an amount, or an amount over a second figure (the other side of
// a cross-currency transfer as a `muted` label-size Amount).
function RowTrailing({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="row-trailing"
      className={cn("flex shrink-0 flex-col items-end text-right", className)}
      {...props}
    />
  );
}

export { Row, RowContent, RowTitle, RowDescription, RowTrailing };
export type { RowProps };
