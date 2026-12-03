import { FlaskIcon } from "@phosphor-icons/react";

import { Button } from "#/components/ui/button.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { useSignOut } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

// Always visible in demo mode: the data is made up and changes are not kept. Leaving ends the
// demo and returns to the connect screen. One slim row beside its button; on a phone the note
// and the button say it in a word each, so the row stays one line, and the note keeps the page's
// 8px gutter itself, since the main zone runs to the screen's sides there (Page).
export function DemoBanner() {
  const leave = useSignOut();
  return (
    <div
      role="note"
      className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface py-1.5 pr-1.5 pl-5 type-label font-normal text-foreground max-sm:mx-2 max-sm:min-h-10 max-sm:gap-2 max-sm:py-0.5 max-sm:pl-3.5"
    >
      <FlaskIcon aria-hidden className="size-[18px] shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate">
        <span className="max-sm:hidden">{m.demo_banner()}</span>
        <span className="sm:hidden">{m.demo_banner_short()}</span>
      </span>
      <Button variant="ghost" size="sm" disabled={leave.isPending} onClick={() => leave.mutate()}>
        {leave.isPending && <Spinner data-icon="inline-start" />}
        <span className="max-sm:hidden">{m.demo_leave()}</span>
        <span className="sm:hidden">{m.demo_leave_short()}</span>
      </Button>
    </div>
  );
}
