import { getRouteApi } from "@tanstack/react-router";

import { Card } from "#/components/ui/card.tsx";
import { Sheet, SheetContent } from "#/components/ui/sheet.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";

import { TransactionEditor } from "./transaction-editor.tsx";

const route = getRouteApi("/(app)/transactions/");

// The detail opens as a 420px pane beside the list on wide screens, as a full-height sheet on
// tablets, and as a sheet from the bottom on phones, where the save button is in thumb reach
// (DESIGN.md, Layout). Which transaction is open is the `open` search param.
export function EditorPane({ ledger }: { ledger: Ledger }) {
  const { open, copy } = route.useSearch();
  const navigate = route.useNavigate();
  const wide = useMediaQuery("(min-width: 1280px)");
  const phone = useMediaQuery("(max-width: 639px)");
  if (!open) return null;

  const close = () =>
    void navigate({ search: (prev) => ({ ...prev, open: undefined, copy: undefined }) });
  // a new key per opened transaction starts the form afresh
  const editor = (
    <TransactionEditor
      key={`${open}:${copy ?? ""}`}
      ledger={ledger}
      open={open}
      copy={copy}
      onClose={close}
    />
  );

  if (wide) {
    return <Card className="w-pane shrink-0 gap-0 py-0">{editor}</Card>;
  }
  return (
    <Sheet open onOpenChange={(next) => !next && close()}>
      <SheetContent
        side={phone ? "bottom" : "right"}
        showCloseButton={false}
        className="gap-0 data-[side=bottom]:max-h-[94dvh] data-[side=bottom]:rounded-t-4xl data-[side=right]:w-full data-[side=right]:sm:max-w-(--spacing-pane)"
      >
        {editor}
      </SheetContent>
    </Sheet>
  );
}
