import { getRouteApi } from "@tanstack/react-router";

import { Card } from "#/components/ui/card.tsx";
import { Sheet, SheetContent } from "#/components/ui/sheet.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { useMediaQuery } from "#/hooks/use-media-query.ts";

import { TransactionEditor } from "./transaction-editor.tsx";

const route = getRouteApi("/(app)/transactions/");

// The detail opens as a 420px pane beside the list on wide screens and as a full-height sheet on
// narrow ones (DESIGN.md, Layout). Which transaction is open is the `open` search param.
export function EditorPane({ ledger }: { ledger: Ledger }) {
  const { open, copy } = route.useSearch();
  const navigate = route.useNavigate();
  const wide = useMediaQuery("(min-width: 1280px)");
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
        side="right"
        showCloseButton={false}
        className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-(--spacing-pane)"
      >
        {editor}
      </SheetContent>
    </Sheet>
  );
}
