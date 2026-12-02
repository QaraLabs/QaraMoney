import { cn } from "cn";

// What a chart says on hover (DESIGN.md, Charts): the point's title, every series with its exact
// value, then the total, and where a value was converted, how. Rendered into the chart's own
// tooltip through `renderTooltipBody`, which places it and leaves its look to the body: the
// raised surface with the floating-layer shadow (DESIGN.md, Charts). The amounts are `Amount`s, so they follow the
// currency format and hide with the savings.
//
//   <ChartTooltip>
//     <ChartTooltipTitle>1 April 2026</ChartTooltipTitle>
//     <ChartTooltipRow>
//       <ChartSwatch color="var(--savings)" />
//       <ChartTooltipLabel>Steppe Deposit</ChartTooltipLabel>
//       <Amount … size="label" />
//     </ChartTooltipRow>
//     <ChartTooltipRow total>…</ChartTooltipRow>
//     <ChartTooltipNote>Rates of 31 March 2026</ChartTooltipNote>
//   </ChartTooltip>

function ChartTooltip({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip"
      className={cn(
        "grid max-w-80 min-w-52 grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-1.5 rounded-xl border border-border bg-surface-raised p-3 type-label text-foreground shadow-2xl",
        className,
      )}
      {...props}
    />
  );
}

function ChartTooltipTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip-title"
      className={cn("col-span-full mb-0.5 type-label font-semibold text-foreground", className)}
      {...props}
    />
  );
}

// One series: a swatch, its name, and its value. `total` sets the closing line apart with a rule
// above it; a row without a swatch leaves the swatch column empty, so the names stay aligned.
function ChartTooltipRow({
  total = false,
  className,
  ...props
}: React.ComponentProps<"div"> & { total?: boolean }) {
  return (
    <div
      data-slot="chart-tooltip-row"
      data-total={total || undefined}
      className={cn(
        "col-span-full grid grid-cols-subgrid items-center tabular-nums data-total:mt-0.5 data-total:border-t data-total:border-border data-total:pt-2",
        className,
      )}
      {...props}
    />
  );
}

function ChartTooltipLabel({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="chart-tooltip-label"
      className={cn(
        "col-start-2 min-w-0 truncate font-normal text-muted-foreground in-data-total:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

// A quiet line under the figures: the rates a converted value used.
function ChartTooltipNote({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-tooltip-note"
      className={cn("col-span-full mt-1 font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}

export { ChartTooltip, ChartTooltipTitle, ChartTooltipRow, ChartTooltipLabel, ChartTooltipNote };
