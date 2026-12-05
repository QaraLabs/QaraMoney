import { cn } from "cn";

// A headline figure (DESIGN.md, Stat): a label, the value in the headline style, and an optional
// line or delta under it. Several stats in a row share one surface and are separated by spacing,
// never by cards of their own: put them in a `StatGroup` inside one Card.
//
//   <StatGroup>
//     <Stat>
//       <StatLabel>Income</StatLabel>
//       <StatValue><Amount tone="income" size="title" … /></StatValue>
//       <StatDetail>4% more than October</StatDetail>
//     </Stat>
//   </StatGroup>

// On a phone the stats sit two to a row (`grid`), where one column would stack four stats into a
// tall strip; a group of three would leave the third alone on its row, so it takes `rows`: one
// line per stat, the label on the left and the figure on the right.
function StatGroup({
  className,
  layout = "grid",
  ...props
}: React.ComponentProps<"div"> & { layout?: "grid" | "rows" }) {
  return (
    <div
      data-slot="stat-group"
      data-layout={layout}
      className={cn(
        "group/stat-group grid grid-cols-2 gap-x-4 gap-y-6 data-[layout=rows]:max-sm:grid-cols-1 data-[layout=rows]:max-sm:gap-y-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] sm:gap-8",
        className,
      )}
      {...props}
    />
  );
}

function Stat({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat"
      className={cn(
        "flex min-w-0 flex-col gap-1.5 group-data-[layout=rows]/stat-group:max-sm:flex-row group-data-[layout=rows]/stat-group:max-sm:items-baseline group-data-[layout=rows]/stat-group:max-sm:justify-between group-data-[layout=rows]/stat-group:max-sm:gap-4",
        className,
      )}
      {...props}
    />
  );
}

function StatLabel({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-label"
      className={cn("truncate type-body text-muted-foreground", className)}
      {...props}
    />
  );
}

function StatValue({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-value"
      className={cn("flex flex-wrap items-center gap-2 type-headline text-foreground", className)}
      {...props}
    />
  );
}

// The line under the value: a comparison in words, or a DeltaPill. Two facts take `lines`: one
// block, each child on its own line.
function StatDetail({
  className,
  layout = "text",
  ...props
}: React.ComponentProps<"div"> & { layout?: "text" | "lines" }) {
  return (
    <div
      data-slot="stat-detail"
      data-layout={layout}
      className={cn(
        "type-label font-normal text-muted-foreground data-[layout=lines]:flex data-[layout=lines]:flex-col",
        className,
      )}
      {...props}
    />
  );
}

export { StatGroup, Stat, StatLabel, StatValue, StatDetail };
