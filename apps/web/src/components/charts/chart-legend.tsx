import { cn } from "cn";

import { Toggle } from "#/components/ui/toggle.tsx";

import { ChartSwatch } from "./chart-swatch.tsx";

// A chart's legend (DESIGN.md, Charts): one chip per series that shows or hides it. A shown series
// is a pressed chip; a hidden one keeps its chip, unpressed and muted, so it can come back. The
// chart owns which series are shown.
//
//   <ChartLegend aria-label="Series">
//     <ChartLegendItem color="var(--savings)" pressed={shown.value} onPressedChange={…}>
//       Savings value
//     </ChartLegendItem>
//   </ChartLegend>

function ChartLegend({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="chart-legend"
      role="group"
      className={cn("flex flex-wrap items-center gap-1", className)}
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
