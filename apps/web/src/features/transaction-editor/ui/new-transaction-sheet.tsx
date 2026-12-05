import { useSearch } from "@tanstack/react-router";

import { useLedger } from "#/hooks/use-ledger.ts";
import { useOverlay } from "#/lib/navigation.ts";

import { useOnTransactions } from "../lib/new-transaction.ts";
import { LazyTransactionEditor } from "./lazy-transaction-editor.tsx";
import { TransactionEditorSheet } from "./transaction-editor-sheet.tsx";

/** A new transaction over a screen other than Transactions (`useNewTransaction`). */
export function NewTransactionSheet() {
  const [open, setOpen] = useOverlay("new-transaction");
  const onTransactions = useOnTransactions();
  const { account } = useSearch({ strict: false });
  const state = useLedger();
  if (!open || onTransactions || state.status !== "ready") return null;

  const close = () => setOpen(false);
  return (
    <TransactionEditorSheet onClose={close}>
      <LazyTransactionEditor ledger={state.ledger} open="new" account={account} onClose={close} />
    </TransactionEditorSheet>
  );
}
