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
import {
  CategoryChip,
  DayHeader,
  TransactionRow,
  transactionParts,
} from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import type { DayGroup } from "#/lib/day-groups.ts";
import { formatDate } from "#/lib/format-date.ts";
import { flowsOf, movementTone, shownAmount } from "#/lib/ledger.ts";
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
// next. A row opens its plan in the editor. Both lists are laid out as the Transactions list is:
// the same day headings with the day's totals, and rows whose chips line up with the card's title.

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
    const context = {
      currency: ledger.currency,
      rates: ledger.instruments,
      accountsById: ledger.accountsById,
    };
    return {
      due: [...days]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, list]) => {
          const transactions = list.map((mk) => transactionOf(mk, mk.date));
          const flows = flowsOf(transactions, context);
          const group: DayGroup = {
            date: key === "" ? (list[0]?.date ?? today) : key,
            transactions,
            expenses: flows.expenses,
            income: flows.income,
          };
          return { overdue: key === "", group, markers: list };
        }),
      plans: running.map((r) => ({ reminder: r, next: next.get(r.id) })),
    };
  }, [reminders, markers, today, ledger]);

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
        <CardContent>
          {due.length === 0 && <p className="text-muted-foreground">{m.plan_upcoming_empty()}</p>}
          {/* rows 12px out, as in every card that lists rows; the actions take a column of their
              own, so the day's totals stay over the amounts */}
          <div className="-mx-3 -mt-3 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-1">
            {due.map(({ overdue, group, markers: list }) => (
              <section
                key={overdue ? "" : group.date}
                className="col-span-full grid grid-cols-subgrid"
              >
                <DayHeader
                  group={group}
                  currency={ledger.currencyOf(ledger.currency)}
                  title={
                    overdue ? <span className="text-negative">{m.plan_overdue()}</span> : undefined
                  }
                />
                <span />
                {list.map((mk) => (
                  <div key={mk.id} className="col-span-full grid grid-cols-subgrid items-center">
                    <TransactionRow
                      transaction={transactionOf(mk, mk.date)}
                      ledger={ledger}
                      render={<button type="button" onClick={() => onOpen(mk.reminder)} />}
                      aria-label={
                        overdue ? `${m.plan_overdue()}, ${formatDate(mk.date, locale)}` : undefined
                      }
                    />
                    <div className="flex gap-1">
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
                  </div>
                ))}
              </section>
            ))}
          </div>
        </CardContent>
      </Card>
      {plans.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{m.plan_all()}</CardTitle>
          </CardHeader>
          <CardContent className="-mx-3 flex flex-col">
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
  // named as its transactions will be: the category, or `A → B` for a transfer; the payee goes below
  const t = transactionOf(r, next ?? r.startDate);
  const { movement, category, label, account, payee } = transactionParts(t, ledger);
  const transfer = movement !== "income" && movement !== "expense";
  const amount = shownAmount(t, movement);
  return (
    <Row render={<button type="button" onClick={onOpen} />}>
      <CategoryChip movement={movement} category={category} tagsById={ledger.tagsById} />
      <RowContent>
        <RowTitle>{transfer ? account : label}</RowTitle>
        <RowDescription>
          {[
            repeatLabel(r),
            next ? m.plan_next({ date: formatDate(next, locale) }) : m.plan_no_next(),
            transfer ? label : payee,
          ]
            .filter(Boolean)
            .join(" · ")}
        </RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount
          value={amount}
          currency={ledger.currencyOf(amount.instrument)}
          tone={movementTone[movement]}
        />
      </RowTrailing>
    </Row>
  );
}
