import { RailMark } from "#/components/blocks/app-rail/index.ts";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { m } from "#/shared/i18n/messages.js";

// What shows while the session state is read from this device: the frame of the shell with
// quiet placeholders, never the wrong screen. It follows the shell's layout at every width: a
// rail, or on a phone a bar along the bottom.
export function ShellSkeleton() {
  return (
    <div
      data-slot="app-shell"
      className="flex h-dvh bg-background max-sm:flex-col"
      aria-busy
      aria-label={m.status_loading()}
    >
      <div className="flex shrink-0 items-center gap-2 max-sm:order-last max-sm:h-16 max-sm:justify-around sm:w-rail sm:flex-col sm:pb-4">
        <RailMark />
        <Skeleton className="size-12 rounded-4xl" />
        <Skeleton className="size-12 rounded-4xl" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 gap-3 py-3 pr-3 max-sm:gap-2 max-sm:px-2 max-sm:pt-2 max-sm:pb-2">
        <div className="hidden w-panel shrink-0 rounded-2xl bg-surface lg:block" />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Skeleton className="mx-6 mt-5 h-8 w-44" />
          <div className="flex-1 rounded-2xl bg-surface" />
        </div>
      </div>
    </div>
  );
}
