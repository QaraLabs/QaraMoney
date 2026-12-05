import { useMemo, useState } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import { Progress } from "#/components/ui/progress.tsx";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { monthBreakdown, type BreakdownKind } from "#/lib/breakdown.ts";
import { categoryColor } from "#/lib/category.ts";
import { subtractMoney } from "#/lib/money.ts";
import { isoDate, type Month } from "#/lib/month.ts";
import { useBudgets } from "#/shared/api/zenmoney/budgets.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useReminderMarkers } from "#/shared/api/zenmoney/reminders.ts";
import { m } from "#/shared/i18n/messages.js";

import { budgetView, usedShare, type BudgetLine } from "../-lib/budget.ts";
import { PlanField } from "./plan-field.tsx";

// The month's budget (DESIGN.md, Plans): the total planned against the total, then each category
// with its bar, what it took of its plan and what is left, its subcategories under it, and its plan
// typed in place (`PlanField`). Amounts are in the main currency, as ZenMoney keeps budgets.
// A category with no plan and nothing spent stays out of the list until asked for, where it can
// get a plan.

const isEmpty = (line: BudgetLine) => line.plan.units === 0 && line.actual.units === 0;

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
  const budgets = useBudgets(month, month).data;
  const markers = useReminderMarkers().data;
  const [showEmpty, setShowEmpty] = useState(false);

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
  let hidden = 0;
  const groups = view.groups.flatMap((group) => {
    if (isEmpty(group)) {
      hidden += 1;
      return showEmpty ? [{ group, lines: group.lines }] : [];
    }
    const lines = showEmpty ? group.lines : group.lines.filter((l) => !isEmpty(l));
    hidden += group.lines.filter(isEmpty).length;
    return [{ group, lines }];
  });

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
          {groups.map(({ group, lines }) => (
            <section key={group.tag.id} className="flex flex-col gap-3">
              <BudgetRow
                line={group}
                ledger={ledger}
                month={month}
                kind={kind}
                editable={group.lines.length === 0}
              />
              {lines.length > 0 && (
                <div className="flex flex-col gap-3 pl-12 max-sm:pl-6">
                  {lines.map((line) => (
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
        {hidden > 0 && (
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => setShowEmpty((v) => !v)}
          >
            {showEmpty ? m.plan_budget_hide_empty() : m.plan_budget_show_empty({ count: hidden })}
          </Button>
        )}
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
  const currency = ledger.currencyOf(ledger.currency);
  const share = usedShare(line);
  const over = share !== null && share > 1 && kind === "expense";
  const name = own ? m.plan_budget_own({ name: line.tag.title }) : line.tag.title;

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
        <PlanField
          plan={line.plan}
          locked={line.locked}
          row={line.row}
          month={month}
          tag={line.tag.id}
          kind={kind}
          user={ledger.user.id}
          label={m.plan_budget_field({ name })}
          className="shrink-0"
        />
      )}
    </div>
  );
}
