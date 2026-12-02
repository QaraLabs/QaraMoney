import { cn } from "cn";

// The top of a screen: its title in the headline style on the left, the screen's controls (period,
// search, New) on the right. It sits on the page background above the screen's surfaces, on their
// edges: the title starts where the cards start and the controls end where they end.
//
//   <PageHeader>
//     <PageHeaderTitle>Transactions</PageHeaderTitle>
//     <PageHeaderActions>…</PageHeaderActions>
//   </PageHeader>

function PageHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="page-header"
      className={cn("flex min-h-16 flex-wrap items-center gap-x-4 gap-y-2", className)}
      {...props}
    />
  );
}

function PageHeaderTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return (
    <h1
      data-slot="page-header-title"
      className={cn("shrink-0 type-headline text-foreground", className)}
      {...props}
    />
  );
}

function PageHeaderActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-header-actions"
      className={cn("ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2", className)}
      {...props}
    />
  );
}

export { PageHeader, PageHeaderTitle, PageHeaderActions };
