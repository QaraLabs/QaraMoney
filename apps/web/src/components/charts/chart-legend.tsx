import { cn } from "cn";

import { ScrollRow } from "#/components/scroll-row.tsx";
import { Toggle } from "#/components/ui/toggle.tsx";

import { ChartSwatch } from "./chart-swatch.tsx";

// A chart's legend (DESIGN.md, Charts): one chip per series that shows or hides it. A shown series
// is a pressed chip; a hidden one keeps its chip, unpressed and muted, so it can come back. The
// chart owns which series are shown. The chips stay on one line at every width and scroll sideways
// when they do not fit (ScrollRow), so however many series there are, the legend is one control
// tall and the plot under it never moves. The first chip sits on the content edge.
//
//   <ChartLegend aria-label="Series">
//     <ChartLegendItem color="var(--savings)" pressed={shown.value} onPressedChange={…}>
//       Savings value
//     </ChartLegendItem>
//   </ChartLegend>

function ChartLegend({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <ScrollRow
      wrap={false}
      data-slot="chart-legend"
      role="group"
      className={cn("gap-1", className)}
      {...props}
    />
  );
}

function ChartLegendItem({
  color,
  shape,
  children,
  ...props
}: React.ComponentProps<typeof Toggle> & {
  color: string;
  shape?: React.ComponentProps<typeof ChartSwatch>["shape"];
}) {
  return (
    <Toggle size="sm" {...props}>
      <ChartSwatch
        color={color}
        shape={shape}
        className="group-aria-[pressed=false]/toggle:opacity-40"
      />
      {children}
    </Toggle>
  );
}

export { ChartLegend, ChartLegendItem };
