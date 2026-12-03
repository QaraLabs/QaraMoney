import { useSelector } from "@tanstack/react-store";
import { useMemo, useState } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown, type BreakdownKind } from "#/lib/breakdown.ts";
import { categoryColor } from "#/lib/category.ts";
import { localeAtom } from "#/lib/locale.ts";
import { amountInputText, evaluateAmount, subtractMoney } from "#/lib/money.ts";
import { isoDate, type Month } from "#/lib/month.ts";
import { useBudgets, useSaveBudget } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import { budgetRow, budgetView, usedShare, type BudgetLine } from "../-lib/budget.ts";

// The month's budget (DESIGN.md, Plans): the total planned against the total, then each category
// with its bar, what it took of its plan and what is left, its subcategories under it. A plan is
// typed in place and saved on Enter or on leaving the field; an empty one goes back to the
// month's planned operations. Amounts are in the main currency, as ZenMoney keeps budgets.

export function BudgetCard({
  ledger,
  base,
  month,
  kind,
}: {
  ledger: Ledger;
  base: Instrument;
  month: Month;
  kind: BreakdownKind;
}) {
  const today = isoDate(new Date());
  const { transactions, ctx } = useAnalyticsData(ledger, base, month, month, today);
  const budgets = useBudgets(month).data;
  const markers = useReminderMarkers().data;

  const view = useMemo(
    () =>
      transactions && budgets && markers
        ? budgetView({
            month,
            kind,
            currency: ledger.currency,
            rates: ledger.instruments,
            tags: ledger.tags,
            tagsById: ledger.tagsById,
            accountsById: ledger.accountsById,
            budgets,
            markers,
            breakdown: monthBreakdown(transactions, month, kind, "category", ctx),
          })
        : undefined,
    [transactions, budgets, markers, month, kind, ledger, ctx],
  );
  if (!view) return null;
  const currency = ledger.currencyOf(ledger.currency);
  const left = subtractMoney(view.plan, view.actual);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {kind === "expense" ? m.plan_budget_expenses() : m.plan_budget_income()}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <dl className="grid grid-cols-3 gap-4">
          <div>
            <dt className="type-label text-muted-foreground">{m.plan_budget_planned()}</dt>
            <dd>
              <Amount value={view.plan} currency={currency} size="title" />
            </dd>
          </div>
          <div>
            <dt className="type-label text-muted-foreground">
              {kind === "expense" ? m.plan_budget_spent() : m.plan_budget_received()}
            </dt>
            <dd>
              <Amount value={view.actual} currency={currency} size="title" />
            </dd>
          </div>
          <div>
            <dt className="type-label text-muted-foreground">{m.plan_budget_left()}</dt>
            <dd>
              <Amount
                value={left}
                currency={currency}
                size="title"
                tone={kind === "expense" && left.units < 0 ? "negative" : "plain"}
              />
            </dd>
          </div>
        </dl>
        <div className="flex flex-col gap-5">
          {view.groups.map((group) => (
            <section key={group.tag.id} className="flex flex-col gap-3">
              <BudgetRow
                line={group}
                ledger={ledger}
                month={month}
                kind={kind}
                editable={group.lines.length === 0}
              />
              {group.lines.length > 0 && (
                <div className="flex flex-col gap-3 pl-12 max-sm:pl-6">
                  {group.lines.map((line) => (
                    <BudgetRow
                      key={line.tag.id}
                      line={line}
                      ledger={ledger}
                      month={month}
                      kind={kind}
                      editable
                      own={line.tag.id === group.tag.id}
                    />
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

// One category: its chip and name, the bar, spent of planned, and the plan field.
function BudgetRow({
  line,
  ledger,
  month,
  kind,
  editable,
  own = false,
}: {
  line: BudgetLine;
  ledger: Ledger;
  month: Month;
  kind: BreakdownKind;
  /** A category with subcategories shows their sum; its own part is a line under it. */
  editable: boolean;
  /** The category's own part, beside its subcategories. */
  own?: boolean;
}) {
  const locale = useSelector(localeAtom);
  const save = useSaveBudget();
  const currency = ledger.currencyOf(ledger.currency);
  const share = usedShare(line);
  const over = share !== null && share > 1 && kind === "expense";
  const name = own ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title;
  const shown = line.locked ? amountInputText(line.plan.units, locale) : "";
  const [text, setText] = useState(shown);
  const [editing, setEditing] = useState(false);

  const commit = () => {
    setEditing(false);
    const trimmed = text.trim();
    if (trimmed === shown) return;
    const units = trimmed === "" ? null : evaluateAmount(trimmed);
    if (trimmed !== "" && (units === null || units < 0)) {
      setText(shown);
      return;
    }
    save.mutate(
      budgetRow({ month, tag: line.tag.id, kind, amount: units }, line.row, ledger.user.id),
      {
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      },
    );
  };

  return (
    <div className="flex items-center gap-3">
      {!own && (
        <IconChip
          size={line.tag.parent === null ? undefined : "sm"}
          color={categoryColor(line.tag, ledger.tagsById)}
        >
          <CategoryGlyph tag={line.tag} tagsById={ledger.tagsById} label={line.tag.title} />
        </IconChip>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate">{name}</span>
          <span className="shrink-0 type-label text-muted-foreground tabular-nums">
            <Amount
              value={line.actual}
              currency={currency}
              size="label"
              tone={over ? "negative" : "muted"}
            />
            {line.plan.units > 0 && (
              <>
                {" / "}
                <Amount value={line.plan} currency={currency} size="label" tone="muted" />
              </>
            )}
          </span>
        </div>
        <Progress
          value={share === null ? 0 : Math.min(share, 1) * 100}
          aria-label={m.plan_budget_progress({ name })}
        />
      </div>
      {editable && (
        // Enter saves (the field's own submit); leaving the field saves too
        <form
          className="shrink-0"
          onSubmit={(event) => {
            event.preventDefault();
            event.currentTarget.querySelector("input")?.blur();
          }}
        >
          <Input
            aria-label={m.plan_budget_field({ name })}
            inputMode="decimal"
            autoComplete="off"
            className="w-28 text-right tabular-nums"
            placeholder={line.locked ? undefined : amountInputText(line.plan.units, locale)}
            value={editing ? text : shown}
            onFocus={() => {
              setText(shown);
              setEditing(true);
            }}
            onChange={(event) => setText(event.target.value)}
            onBlur={commit}
          />
        </form>
      )}
    </div>
  );
}
