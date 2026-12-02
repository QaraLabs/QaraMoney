import { FlaskIcon } from "@phosphor-icons/react";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { useLock } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

// Always visible in demo mode: the data is made up and changes are not kept. Leaving ends the
// demo and returns to the connect screen. One slim row beside its button, the same note at
// every width.
export function DemoBanner() {
  const lock = useLock();
  return (
    <div
      role="note"
      className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface py-1.5 pr-1.5 pl-5 type-label font-normal text-foreground"
    >
      <FlaskIcon aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">{m.demo_banner()}</span>
      <Button variant="ghost" size="sm" disabled={lock.isPending} onClick={() => lock.mutate()}>
        {lock.isPending && <Spinner data-icon="inline-start" />}
        {m.demo_leave()}
      </Button>
    </div>
  );
}
