import { cn } from "cn";

// The top of a screen: its title in the title style on the left, the screen's controls (period,
// search, New) on the right. It sits on the page background above the screen's surfaces.
//
//   <PageHeader>
//     <PageHeaderTitle>Transactions</PageHeaderTitle>
//     <PageHeaderActions>…</PageHeaderActions>
//   </PageHeader>

function PageHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="page-header"
      className={cn("flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2 px-4", className)}
      {...props}
    />
  );
}

function PageHeaderTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return (
    <h1
      data-slot="page-header-title"
      className={cn("min-w-0 flex-1 truncate type-title text-foreground", className)}
      {...props}
    />
  );
}

function PageHeaderActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-header-actions"
      className={cn("flex flex-wrap items-center gap-2", className)}
      {...props}
    />
  );
}

export { PageHeader, PageHeaderTitle, PageHeaderActions };
