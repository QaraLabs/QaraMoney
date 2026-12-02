import { cn } from "cn";

// A row of controls that wraps from `sm` up and scrolls sideways on a phone instead of wrapping
// into ragged lines (DESIGN.md, Phones): view switches, a chart's legend. The first control sits
// on the content edge; the row itself bleeds to the edge of what holds it (a card's padding, or the
// page's gutter), so controls scroll out at the card's or the screen's edge and the next one
// peeks in, fading over the bleed. It snaps to a control's start, and draws no scrollbar on touch.
// 4px above and below keep a focused control's ring inside the scroller, which clips.
//
//   <ScrollRow aria-label="View">
//     <SegmentedControl …/>
//     <SegmentedControl …/>
//   </ScrollRow>

function ScrollRow({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="scroll-row"
      data-hscroll=""
      className={cn(
        "flex min-w-0 items-center gap-2 sm:flex-wrap",
        "max-sm:-mx-(--bleed) max-sm:-my-1 max-sm:py-1 max-sm:snap-x max-sm:snap-proximity max-sm:scroll-px-(--bleed) max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:px-(--bleed) max-sm:[--bleed:var(--card-spacing,var(--page-gutter,0px))] max-sm:[scrollbar-width:none] max-sm:*:shrink-0 max-sm:*:snap-start max-sm:[&::-webkit-scrollbar]:hidden",
        "max-sm:[mask-image:linear-gradient(to_right,transparent,black_var(--bleed),black_calc(100%-var(--bleed)),transparent)]",
        className,
      )}
      {...props}
    />
  );
}

export { ScrollRow };
