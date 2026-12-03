import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { Input } from "#/components/ui/input.tsx";
import { toast } from "#/components/ui/toast.tsx";
import type { BreakdownKind } from "#/lib/breakdown.ts";
import { localeAtom } from "#/lib/locale.ts";
import { amountInputText, evaluateAmount, type Money } from "#/lib/money.ts";
import type { Month } from "#/lib/month.ts";
import { useSaveBudget, type Budget } from "#/shared/api/zenmoney/budgets.ts";
import { m } from "#/shared/i18n/messages.js";

import { budgetRow } from "../-lib/budget.ts";

// A category's plan for a month, typed in place (DESIGN.md, Plans): saved on Enter or on leaving
// the field. A typed plan shows as typed; an unlocked one (the month's planned operations) is the
// placeholder, and an empty field goes back to it. Budget's rows and the year's cells both use it.

export function PlanField({
  plan,
  locked,
  row,
  month,
  tag,
  kind,
  user,
  label,
  variant,
  className,
}: {
  plan: Money;
  locked: boolean;
  /** The stored row, to keep its other side. */
  row: Budget | undefined;
  month: Month;
  tag: string;
  kind: BreakdownKind;
  user: number;
  label: string;
  variant?: "default" | "cell";
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const save = useSaveBudget();
  const shown = locked ? amountInputText(plan.units, locale) : "";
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
    save.mutate(budgetRow({ month, tag, kind, amount: units }, row, user), {
      onError: () =>
        toast.add({
          title: m.editor_save_failed(),
          description: m.editor_undone(),
          type: "error",
        }),
    });
  };

  return (
    // Enter saves (the field's own submit); leaving the field saves too
    <form
      className={className}
      onSubmit={(event) => {
        event.preventDefault();
        event.currentTarget.querySelector("input")?.blur();
      }}
    >
      <Input
        variant={variant}
        aria-label={label}
        inputMode="decimal"
        autoComplete="off"
        className={variant === "cell" ? undefined : "w-28 text-right tabular-nums"}
        placeholder={locked ? undefined : amountInputText(plan.units, locale)}
        value={editing ? text : shown}
        onFocus={() => {
          setText(shown);
          setEditing(true);
        }}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
      />
    </form>
  );
}
