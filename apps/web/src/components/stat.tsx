import { cn } from "cn";

import { Card, CardContent } from "#/components/ui/card.tsx";

// A headline figure (DESIGN.md, Stat): a label, the value in the headline style, and an optional
// line or delta under it. Stats that share one surface sit in a `StatGroup` inside one Card,
// separated by spacing. A screen's own headline figures (the Overview's month) take a Card each,
// with the smaller figures a value breaks into as `StatFacts` at the card's foot.
//
//   <StatGroup>
//     <Stat>
//       <StatLabel>Income</StatLabel>
//       <StatValue><Amount tone="income" size="title" … /></StatValue>
//       <StatDetail>4% more than October</StatDetail>
//     </Stat>
//   </StatGroup>
//
//   <StatCards>
//     <StatCard>
//       <StatLabel>Net</StatLabel>
//       <StatValue>…</StatValue>
//       <StatFacts>
//         <StatFact>
//           <StatFactLabel>Saved</StatFactLabel>
//           <StatFactValue><Amount tone="muted" size="label" … /></StatFactValue>
//         </StatFact>
//       </StatFacts>
//     </StatCard>
//   </StatCards>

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

// The smaller figures a value breaks into: one per line, the name on the left and the figure on
// the right, so the figures share an edge. It sits at the foot of a stat that fills its card, so
// the facts of cards in one row line up whatever stands over them.
function StatFacts({ className, ...props }: React.ComponentProps<"dl">) {
  return (
    <dl
      data-slot="stat-facts"
      className={cn(
        "mt-auto flex flex-col gap-1 pt-2.5 type-label font-normal text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

function StatFact({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="stat-fact"
      className={cn("flex items-baseline justify-between gap-4", className)}
      {...props}
    />
  );
}

function StatFactLabel({ className, ...props }: React.ComponentProps<"dt">) {
  return (
    <dt data-slot="stat-fact-label" className={cn("min-w-0 truncate", className)} {...props} />
  );
}

function StatFactValue({ className, ...props }: React.ComponentProps<"dd">) {
  return <dd data-slot="stat-fact-value" className={cn("shrink-0", className)} {...props} />;
}

// A row of stat cards. It goes by its own width, not the screen's, as a panel beside it opens and
// closes: four to a row, two by two under that, one per line when narrow. Each card is a container,
// and a headline value steps down to what a narrow card leaves (its width less the padding), so a
// seven-figure amount with its cents stays on one line with four to a row.
function StatCards({ className, children, ...props }: React.ComponentProps<"div">) {
  return (
    <div data-slot="stat-cards" className={cn("@container", className)} {...props}>
      <div className="grid gap-3 [--headline-fit:max(20px,(100cqw_-_48px)_*_0.11)] *:@container max-sm:gap-2 @2xl:grid-cols-2 @4xl:grid-cols-4">
        {children}
      </div>
    </div>
  );
}

/** A stat in a card of its own: the stat fills the card, so `StatFacts` reach its foot. */
function StatCard({ className, children, ...props }: React.ComponentProps<typeof Card>) {
  return (
    <Card data-slot="stat-card" className={className} {...props}>
      <CardContent className="flex-1">
        <Stat className="h-full">{children}</Stat>
      </CardContent>
    </Card>
  );
}

export {
  StatGroup,
  Stat,
  StatLabel,
  StatValue,
  StatDetail,
  StatFacts,
  StatFact,
  StatFactLabel,
  StatFactValue,
  StatCards,
  StatCard,
};
