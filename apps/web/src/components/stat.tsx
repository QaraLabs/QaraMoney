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

function StatGroup({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-group"
      // Two to a row on a phone, where one column would stack four stats into a tall strip.
      className={cn(
        "grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))] sm:gap-8",
        className,
      )}
      {...props}
    />
  );
}

function Stat({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="stat" className={cn("flex min-w-0 flex-col gap-1.5", className)} {...props} />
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

// The line under the value: a comparison in words, or a DeltaPill.
function StatDetail({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-detail"
      className={cn("type-label font-normal text-muted-foreground", className)}
      {...props}
    />
  );
}

export { StatGroup, Stat, StatLabel, StatValue, StatDetail };
