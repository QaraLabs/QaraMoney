import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link, useElementScrollRestoration } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useMemo, useRef, useState } from "react";

import { ConvertedAmount } from "#/components/money/converted-amount.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatDay } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import type { DayGroup } from "../-lib/day-groups.ts";

const route = getRouteApi("/(app)/transactions/");

type Item =
  | { readonly kind: "day"; readonly key: string; readonly group: DayGroup }
  | { readonly kind: "row"; readonly key: string; readonly transaction: Transaction };

const DAY_HEIGHT = 44;
const ROW_HEIGHT = 56;

// The list, by day, virtualised, its rows 16px in from the card like every card's content: a month of a busy account or a search over every year stays
// fast. One row at a time is in the tab order; J and K (or the arrows inside the list) move it,
// Enter opens it, and while a transaction is open they open the next one instead.
export function TransactionList({
  groups,
  ledger,
}: {
  groups: readonly DayGroup[];
  ledger: Ledger;
}) {
  const { open } = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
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

  return (
    <div
      ref={scrollRef}
      data-scroll-restoration-id="transaction-list"
      className="min-h-0 flex-1 overflow-y-auto px-3 pb-3 [scrollbar-gutter:stable]"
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
                <div className="flex h-11 items-end justify-between gap-3 px-3 pb-2">
                  <h2 className="truncate type-label text-muted-foreground">
                    {formatDay(item.group.date, locale)}
                  </h2>
                  <span className="flex shrink-0 items-center gap-1.5 type-label font-normal text-muted-foreground">
                    {item.group.expenses.money.units !== 0 && (
                      <ConvertedAmount
                        total={item.group.expenses}
                        currency={main}
                        tone="muted"
                        size="label"
                      />
                    )}
                    {item.group.expenses.money.units !== 0 &&
                      item.group.income.money.units !== 0 &&
                      " · "}
                    {item.group.income.money.units !== 0 && (
                      <ConvertedAmount
                        total={item.group.income}
                        currency={main}
                        tone="income"
                        size="label"
                      />
                    )}
                  </span>
                </div>
              ) : (
                <div>
                  <TransactionRow
                    transaction={item.transaction}
                    ledger={ledger}
                    selected={open === item.key}
                    aria-current={open === item.key ? "true" : undefined}
                    render={
                      <Link
                        to="/transactions"
                        search={(prev) => ({ ...prev, open: item.key, copy: undefined })}
                        tabIndex={current === item.key ? 0 : -1}
                        onFocus={() => setCursor(item.key)}
                      />
                    }
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
