import { RailMark } from "#/components/blocks/app-rail/index.ts";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { m } from "#/shared/i18n/messages.js";

// What shows while the session state is read from this device: the frame of the shell with
// quiet placeholders, never the wrong screen. It follows the shell's layout at every width: a
// rail, or on a phone a bar along the bottom.
export function ShellSkeleton() {
  return (
    <div
      className="flex h-dvh bg-background max-sm:flex-col"
      aria-busy
      aria-label={m.status_loading()}
    >
      <div className="flex shrink-0 items-center gap-3 max-sm:order-last max-sm:h-14 max-sm:justify-around sm:w-rail sm:flex-col sm:pb-3">
        <RailMark />
        <Skeleton className="size-9 rounded-lg" />
        <Skeleton className="size-9 rounded-lg" />
      </div>
      <div className="flex min-h-0 min-w-0 flex-1 gap-2 py-2 pr-2 max-sm:pb-0 max-sm:pl-2">
        <div className="hidden w-panel shrink-0 rounded-xl bg-surface lg:block" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="mx-4 mt-4 h-6 w-40" />
          <div className="flex-1 rounded-xl bg-surface" />
        </div>
      </div>
    </div>
  );
}
