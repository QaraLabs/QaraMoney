import { FlaskConicalIcon } from "lucide-react";

import { Button } from "#/components/ui/button.tsx";
import { useLock } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

// Always visible in demo mode: the data is made up and changes are not kept. Leaving ends the
// demo and returns to the connect screen. On a phone the note says it in one short line, so it
// stays one slim row beside its button.
export function DemoBanner() {
  const lock = useLock();
  return (
    <div
      role="note"
      className="flex min-h-10 items-center gap-3 rounded-xl bg-surface py-1.5 pr-1.5 pl-4 type-label font-normal text-foreground"
    >
      <FlaskConicalIcon aria-hidden className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 max-sm:hidden">{m.demo_banner()}</span>
      <span className="min-w-0 flex-1 sm:hidden">{m.demo_banner_short()}</span>
      <Button
        variant="tertiary"
        size="compact"
        loading={lock.isPending}
        onClick={() => lock.mutate()}
      >
        {m.demo_leave()}
      </Button>
    </div>
  );
}
