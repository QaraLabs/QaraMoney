import { cn } from "cn";

// A screen in the main zone (DESIGN.md, Layout): one column that owns the screen's scrolling and
// the edges everything in it shares. The page title, every row of controls and every card's outer
// edge sit on the same left and right edge; only text inside a card is inset, by the card's
// padding. Nothing between the page and its rows adds a horizontal padding of its own.
//
// On a phone the page runs to the screen's edges and keeps the 8px gutter (`--page-gutter`) as
// its own padding, so the scroll indicator draws in the gutter, not over the cards, and the
// content scrolls right up to the bottom bar. Where the shell floats New transaction over the
// screen it sets `--fab-clearance`, and the page ends that much lower, so the last card scrolls
// clear of the button.
//
//   <Page>
//     <PageHeader>
//       <PageHeaderTitle>Transactions</PageHeaderTitle>
//       <PageHeaderControls>…search…</PageHeaderControls>
//       <PageHeaderActions>…New…</PageHeaderActions>
//     </PageHeader>
//     <PageToolbar>…filters…</PageToolbar>
//     <Card>…</Card>
//   </Page>
//
// A page whose list scrolls inside a card (Transactions) passes `scroll={false}`. The page is the
// containing block of anything positioned inside it, so an absolutely placed element without a
// positioned ancestor (a screen-reader-only label) scrolls and clips with the page instead of
// stretching the document.

function Page({
  className,
  scroll = true,
  ...props
}: React.ComponentProps<"div"> & { scroll?: boolean }) {
  return (
    <div
      data-slot="page"
      className={cn(
        "relative flex min-h-0 min-w-0 flex-1 flex-col gap-3 max-sm:gap-2 max-sm:px-(--page-gutter) max-sm:[--page-gutter:--spacing(2)]",
        // a list that scrolls inside its card clears the floating button itself
        scroll
          ? "overflow-y-auto *:shrink-0 max-sm:pb-[calc(var(--page-gutter)+var(--fab-clearance,0px))]"
          : "overflow-hidden max-sm:pb-(--page-gutter)",
        className,
      )}
      {...props}
    />
  );
}

// The top of a screen: the title in the headline style, then the screen's controls (period,
// search, a tab switch) and actions (New). From `sm` they share the title's row, on the right,
// and wrap under it when they do not fit. On a phone the title row holds the title and the
// actions; the controls take full-width rows of their own under it, so every phone header has the
// same rhythm whatever the language.
//
// The title's row is the same height on every screen, whatever sits in it: the title sets it (64px
// from `sm`, one control tall on a phone) and every control in a header is one control tall
// (`h-control`), centred in it. So the title and the row's controls are at the same y on every
// screen, and switching screens never moves them. A row that wraps is one control tall, 8px under
// the one above.
function PageHeader({ className, ...props }: React.ComponentProps<"header">) {
  return (
    <header
      data-slot="page-header"
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:pt-2", className)}
      {...props}
    />
  );
}

function PageHeaderTitle({ className, ...props }: React.ComponentProps<"h1">) {
  return (
    <h1
      data-slot="page-header-title"
      className={cn(
        "mr-auto flex min-h-control shrink-0 items-center type-headline text-foreground sm:min-h-16",
        className,
      )}
      {...props}
    />
  );
}

// Controls that change what the screen shows. On a phone they take the rows under the title, and
// a control given `max-sm:flex-1` or `max-sm:w-full` at the call site fills its row.
function PageHeaderControls({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-header-controls"
      className={cn(
        "flex min-w-0 flex-wrap items-center justify-end gap-2 max-sm:order-last max-sm:w-full max-sm:justify-start",
        className,
      )}
      {...props}
    />
  );
}

// Actions (New) stay on the title's row, at its end, at every width.
function PageHeaderActions({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-header-actions"
      className={cn("flex shrink-0 items-center gap-2", className)}
      {...props}
    />
  );
}

// A row of controls under the header (filters, view switches) on the page's edges. It wraps; a
// row that should scroll sideways on a phone instead is a `ScrollRow`.
function PageToolbar({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="page-toolbar"
      className={cn("flex min-w-0 flex-wrap items-center gap-2", className)}
      {...props}
    />
  );
}

export { Page, PageHeader, PageHeaderTitle, PageHeaderControls, PageHeaderActions, PageToolbar };
