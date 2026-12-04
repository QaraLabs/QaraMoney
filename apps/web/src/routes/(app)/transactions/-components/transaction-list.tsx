import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";

import { Checkbox } from "#/components/ui/checkbox.tsx";
import { DayHeader, TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { shortcuts } from "#/lib/shortcuts.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import type { DayGroup } from "#/lib/day-groups.ts";

import { RowMenu } from "./row-menu.tsx";

const route = getRouteApi("/(app)/transactions/");

type Item =
  | { readonly kind: "day"; readonly key: string; readonly group: DayGroup }
  | { readonly kind: "row"; readonly key: string; readonly transaction: Transaction };

const DAY_HEIGHT = 44;
const ROW_HEIGHT = 56;

// The list, by day, virtualised, its rows 16px in from the card like every card's content: a month of a busy account or a search over every year stays
// fast. One row at a time is in the tab order; J and K (or the arrows inside the list) move it,
// Enter opens it, and while a transaction is open they open the next one instead.
//
// Rows are ticked for merging with a checkbox over the category chip: it shows on hover, on
// keyboard focus (Tab from the current row reaches its box), and on every row once one is ticked.
// X ticks the current row. Shift with a click on a row or its box, or Shift+X, ticks every row
// from the last one ticked, as a file list does. ⌘ or Ctrl and a click are left to the link, so
// it still opens a new tab.
export function TransactionList({
  groups,
  ledger,
  selection,
  onToggle,
}: {
  groups: readonly DayGroup[];
  ledger: Ledger;
  /** Ticked row ids. */
  selection: ReadonlySet<string>;
  /** `range`: from the last ticked row to this one, as Shift does. */
  onToggle: (id: string, range: boolean) => void;
}) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  const scrollRef = useRef<HTMLDivElement>(null);
  const main = ledger.currencyOf(ledger.currency);

  const items = useMemo(
    () =>
      groups.flatMap((group): Item[] => [
        { kind: "day", key: `day-${group.date}`, group },
        ...group.transactions.map((t): Item => ({ kind: "row", key: t.id, transaction: t })),
      ]),
    [groups],
  );
  const rowIds = useMemo(
    () => items.flatMap((item) => (item.kind === "row" ? [item.key] : [])),
    [items],
  );
  const shown = useMemo(() => new Set(rowIds), [rowIds]);

  const [cursor, setCursor] = useState<string | undefined>(undefined);
  // the open transaction, else the last one moved to, else the first: the one row in the tab order
  const current =
    (open && shown.has(open) ? open : undefined) ??
    (cursor && shown.has(cursor) ? cursor : rowIds[0]);

  // Back and Forward bring the list back to the row it showed: the router keeps each history entry's
  // scroll (router.tsx), and since the rows can arrive after it restores, the list starts there itself.
  const restored = useElementScrollRestoration({ id: "transaction-list" });
  const virtualizer = useVirtualizer({
    count: items.length,
    initialOffset: restored?.scrollY,
    getScrollElement: () => scrollRef.current,
    estimateSize: (index) => (items[index]?.kind === "day" ? DAY_HEIGHT : ROW_HEIGHT),
    getItemKey: (index) => items[index]?.key ?? index,
    overscan: 10,
  });

  const move = (step: 1 | -1) => {
    const at = current === undefined ? -1 : rowIds.indexOf(current);
    const next = rowIds[Math.min(Math.max(at + step, 0), rowIds.length - 1)];
    if (next === undefined) return;
    setCursor(next);
    virtualizer.scrollToIndex(
      items.findIndex((item) => item.key === next),
      { align: "auto" },
    );
    // the row renders once it is scrolled into the window
    requestAnimationFrame(() =>
      scrollRef.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(next)}"]`)?.focus(),
    );
    if (open && open !== "new") {
      void navigate({ search: (prev) => ({ ...prev, open: next }), replace: true });
    }
  };

  useHotkey("J", () => move(1));
  useHotkey("K", () => move(-1));
  useHotkey("ArrowDown", () => move(1), { target: scrollRef });
  useHotkey("ArrowUp", () => move(-1), { target: scrollRef });
  useHotkey(shortcuts.select, () => {
    if (current !== undefined) onToggle(current, false);
  });
  useHotkey(shortcuts.selectRange, () => {
    if (current !== undefined) onToggle(current, true);
  });

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="transaction-list"
      // on a phone the last row scrolls clear of the floating New transaction (app-shell.tsx)
      className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-gutter:stable] max-sm:pb-[calc(--spacing(3)+var(--fab-clearance,0px))]"
      role="list"
      aria-label={m.nav_transactions()}
    >
      <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
        {virtualizer.getVirtualItems().map((virtual) => {
          const item = items[virtual.index];
          if (!item) return null;
          return (
            <div
              key={virtual.key}
              data-index={virtual.index}
              ref={virtualizer.measureElement}
              className="absolute top-0 left-0 w-full"
              style={{ transform: `translateY(${virtual.start}px)` }}
              role="listitem"
            >
              {item.kind === "day" ? (
                <DayHeader group={item.group} currency={main} />
              ) : (
                <RowMenu transaction={item.transaction} ledger={ledger}>
                  <div className="group/item relative">
                    <TransactionRow
                      transaction={item.transaction}
                      ledger={ledger}
                      selected={open === item.key || selection.has(item.key)}
                      aria-current={open === item.key ? "true" : undefined}
                      render={
                        <Link
                          to="/transactions"
                          search={(prev) => ({ ...prev, open: item.key, copy: undefined })}
                          tabIndex={current === item.key ? 0 : -1}
                          onFocus={() => setCursor(item.key)}
                          onClick={(event) => {
                            // Shift ticks a range instead of opening a new window
                            if (!event.shiftKey) return;
                            event.preventDefault();
                            onToggle(item.key, true);
                          }}
                        />
                      }
                    />
                    {/* A sibling of the link, not inside it, covering the chip in a neutral one. */}
                    <span
                      data-shown={selection.size > 0 || undefined}
                      className="pointer-events-none absolute top-1/2 left-3 grid size-chip -translate-y-1/2 place-items-center rounded-full bg-surface-raised opacity-0 transition-opacity duration-100 group-focus-within/item:pointer-events-auto group-focus-within/item:opacity-100 group-hover/item:pointer-events-auto group-hover/item:opacity-100 data-shown:pointer-events-auto data-shown:opacity-100"
                    >
                      <Checkbox
                        checked={selection.has(item.key)}
                        onCheckedChange={(_, details) =>
                          onToggle(
                            item.key,
                            details.event instanceof MouseEvent && details.event.shiftKey,
                          )
                        }
                        aria-label={m.tx_select()}
                        tabIndex={current === item.key ? 0 : -1}
                        onFocus={() => setCursor(item.key)}
                      />
                    </span>
                  </div>
                </RowMenu>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
