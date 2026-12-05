import { lazy, Suspense, type ComponentProps } from "react";

import { Spinner } from "#/components/ui/spinner.tsx";

// The editor (its form, comboboxes, date picker and receipt scanner) is a chunk of its own for the
// screens that open it only on demand, as a sheet: the app shell for a new transaction and the
// overview for one picked from its list. The app shell fetches it once the browser is idle; opened
// before that, the sheet shows a spinner until it arrives.
const loadEditor = () => import("./transaction-editor.tsx");
const TransactionEditor = lazy(() =>
  loadEditor().then(({ TransactionEditor }) => ({ default: TransactionEditor })),
);

/** Start fetching the editor; safe to call any number of times. */
export function preloadTransactionEditor() {
  void loadEditor();
}

/** `TransactionEditor`, fetched on first render. */
export function LazyTransactionEditor(props: ComponentProps<typeof TransactionEditor>) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center text-muted-foreground">
          <Spinner />
        </div>
      }
    >
      <TransactionEditor {...props} />
    </Suspense>
  );
}
