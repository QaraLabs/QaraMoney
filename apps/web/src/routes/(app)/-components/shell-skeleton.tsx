import { Logo } from "#/components/logo.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { m } from "#/shared/i18n/messages.js";

// What shows while the session state is read from this device: the frame of the shell with
// quiet placeholders, never the wrong screen.
export function ShellSkeleton() {
  return (
    <div className="flex h-dvh bg-background" aria-busy aria-label={m.status_loading()}>
      <div className="flex w-rail shrink-0 flex-col items-center gap-3 py-3">
        <Logo className="mb-3 h-4" aria-hidden />
        <Skeleton className="size-9 rounded-lg" />
        <Skeleton className="size-9 rounded-lg" />
      </div>
      <div className="flex min-w-0 flex-1 gap-2 py-2 pr-2">
        <div className="hidden w-panel shrink-0 rounded-xl bg-surface lg:block" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <Skeleton className="mx-4 mt-3 h-6 w-40" />
          <div className="flex-1 rounded-xl bg-surface" />
        </div>
      </div>
    </div>
  );
}
