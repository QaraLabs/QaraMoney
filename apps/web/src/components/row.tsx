import { mergeProps } from "@base-ui/react/merge-props";
import { useRender } from "@base-ui/react/use-render";
import { cn } from "cn";

// A list row (DESIGN.md, Row): 44px, an icon chip, a title over a muted second line, and the
// amount on the right. Used for transactions, accounts and movements. Hover is the hover wash;
// the selected row is the raised surface with an 8px radius. A row that does something renders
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
}

function Row({ selected = false, render, className, ...props }: RowProps) {
  const dataAttributes = { "data-slot": "row", "data-selected": selected || undefined };
  return useRender({
    defaultTagName: "div",
    render,
    props: mergeProps<"div">(
      {
        ...dataAttributes,
        className: cn(
          "group/row flex min-h-row w-full min-w-0 items-center gap-3 rounded-lg px-3 py-1 text-left type-body text-foreground outline-none",
          // Only an interactive row reacts to the pointer and takes focus.
          // Hover goes part of the way to the selection fill, so it never reads as more selected
          // than the selected row (the generic `hover` wash is brighter than raised in dark).
          "[&:is(a,button)]:cursor-pointer [&:is(a,button)]:transition-colors [&:is(a,button)]:duration-80 [&:is(a,button)]:hover:bg-surface-raised/60",
          "focus-visible:ring-1 focus-visible:ring-ring",
          "data-selected:bg-surface-raised data-selected:hover:bg-surface-raised",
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
