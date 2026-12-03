import { CalendarPlusIcon, CheckIcon, SkipForwardIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { CategoryChip, TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatDate, formatDay } from "#/lib/format-date.ts";
import { categoryOf, movementOf, shownAmount } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { isoDate } from "#/lib/month.ts";
import { shiftDate } from "#/lib/rates.ts";
import {
  useReminderMarkers,
  useReminders,
  useSavePlan,
  type Reminder,
  type ReminderMarker,
} from "#/shared/api/zenmoney/reminders.ts";
import type { DiffPayload } from "#/shared/api/zenmoney/schema.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  processMarkerChanges,
  repeatOf,
  skipMarkerChanges,
  transactionOf,
} from "../-lib/schedule.ts";
import { repeatLabel } from "./plan-editor.tsx";

// Planned operations (DESIGN.md, Plans): what is due, the overdue first, for the next month, each
// recorded or skipped where it stands; then every plan still running, with how often and when
// next. A row opens its plan in the editor.

/** How far ahead the list of what is due looks. */
const UPCOMING_DAYS = 31;

export function PlannedOperations({
  ledger,
  onOpen,
}: {
  ledger: Ledger;
  onOpen: (id: string) => void;
}) {
  const locale = useSelector(localeAtom);
  const today = isoDate(new Date());
  const reminders = useReminders().data;
  const markers = useReminderMarkers().data;
  const save = useSavePlan();

  const { due, plans } = useMemo(() => {
    const planned = (markers ?? []).filter((mk) => mk.state === "planned");
    const until = shiftDate(today, UPCOMING_DAYS);
    const days = new Map<string, ReminderMarker[]>();
    for (const mk of planned) {
      if (mk.date > until) continue;
      // everything overdue shows under one heading, before today
      const key = mk.date < today ? "" : mk.date;
      days.set(key, [...(days.get(key) ?? []), mk]);
    }
    const next = new Map<string, string>();
    for (const mk of planned)
      if (mk.date >= today && (next.get(mk.reminder) ?? "9999") > mk.date)
        next.set(mk.reminder, mk.date);
    const running = (reminders ?? [])
      .filter((r) => next.has(r.id) || r.endDate === null || r.endDate >= today)
      .filter((r) => next.has(r.id) || repeatOf(r) !== "once")
      .sort((a, b) => (next.get(a.id) ?? "9999").localeCompare(next.get(b.id) ?? "9999"));
    return {
      due: [...days].sort(([a], [b]) => a.localeCompare(b)),
      plans: running.map((r) => ({ reminder: r, next: next.get(r.id) })),
    };
  }, [reminders, markers, today]);

  const apply = (changes: DiffPayload, done: string) =>
    save.mutate(changes, {
      onSuccess: () => toast.add({ title: done, type: "success" }),
      onError: () =>
        toast.add({ title: m.editor_save_failed(), description: m.editor_undone(), type: "error" }),
    });

  if (reminders === undefined || markers === undefined) return null;
  if (plans.length === 0 && due.length === 0)
    return (
      <Card>
        <CardContent>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <CalendarPlusIcon />
              </EmptyMedia>
              <EmptyTitle>{m.plan_empty_title()}</EmptyTitle>
              <EmptyDescription>{m.plan_empty_description()}</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button onClick={() => onOpen("new")}>{m.plan_new()}</Button>
            </EmptyContent>
          </Empty>
        </CardContent>
      </Card>
    );

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>{m.plan_upcoming()}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {due.length === 0 && <p className="text-muted-foreground">{m.plan_upcoming_empty()}</p>}
          {due.map(([day, list]) => (
            <section key={day} className="flex flex-col">
              <h2
                className={
                  day === "" ? "type-label text-negative" : "type-label text-muted-foreground"
                }
              >
                {day === "" ? m.plan_overdue() : formatDay(day, locale)}
              </h2>
              {list.map((mk) => (
                <div key={mk.id} className="flex items-center gap-1">
                  <TransactionRow
                    className="min-w-0 flex-1"
                    transaction={transactionOf(mk, mk.date)}
                    ledger={ledger}
                    render={<button type="button" onClick={() => onOpen(mk.reminder)} />}
                    aria-label={
                      day === "" ? `${m.plan_overdue()}, ${formatDate(mk.date, locale)}` : undefined
                    }
                  />
                  <IconAction
                    label={m.plan_record()}
                    onClick={() => apply(processMarkerChanges(mk, today), m.plan_recorded())}
                  >
                    <CheckIcon />
                  </IconAction>
                  <IconAction
                    label={m.plan_skip()}
                    onClick={() => apply(skipMarkerChanges(mk), m.plan_skipped())}
                  >
                    <SkipForwardIcon />
                  </IconAction>
                </div>
              ))}
            </section>
          ))}
        </CardContent>
      </Card>
      {plans.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{m.plan_all()}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col">
            {plans.map(({ reminder, next }) => (
              <PlanRow
                key={reminder.id}
                reminder={reminder}
                next={next}
                ledger={ledger}
                onOpen={() => onOpen(reminder.id)}
              />
            ))}
          </CardContent>
        </Card>
      )}
    </>
  );
}

function IconAction({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={<Button variant="quiet" size="icon-sm" aria-label={label} onClick={onClick} />}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

// A plan: what it is, how often and when next, and its amount.
function PlanRow({
  reminder: r,
  next,
  ledger,
  onOpen,
}: {
  reminder: Reminder;
  next: string | undefined;
  ledger: Ledger;
  onOpen: () => void;
}) {
  const locale = useSelector(localeAtom);
  const movement = movementOf(r, ledger.accountsById);
  const category = categoryOf(r, ledger.tagsById);
  const merchant = r.merchant === null ? undefined : ledger.merchantsById.get(r.merchant);
  const from = ledger.accountsById.get(r.outcomeAccount)?.title ?? m.tx_unknown_account();
  const to = ledger.accountsById.get(r.incomeAccount)?.title ?? m.tx_unknown_account();
  const income = movement === "income" || movement === "expense";
  // as a transaction row has it: the category, or `A → B` for a transfer; the payee goes below
  const title = income
    ? (category?.title ?? (movement === "income" ? m.tx_income() : m.tx_no_category()))
    : `${from} → ${to}`;
  const payee = income ? (merchant?.title ?? r.payee) : null;
  const amount = shownAmount(r, movement);
  return (
    <Row render={<button type="button" onClick={onOpen} />}>
      <CategoryChip movement={movement} category={category} tagsById={ledger.tagsById} />
      <RowContent>
        <RowTitle>{title}</RowTitle>
        <RowDescription>
          {[
            repeatLabel(r),
            next ? m.plan_next({ date: formatDate(next, locale) }) : m.plan_no_next(),
            payee,
          ]
            .filter(Boolean)
            .join(" · ")}
        </RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount
          value={amount}
          currency={ledger.currencyOf(amount.instrument)}
          tone={movement === "income" ? "income" : "plain"}
        />
      </RowTrailing>
    </Row>
  );
}
