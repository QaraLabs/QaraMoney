import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "#/lib/format-date.ts";
import { currentMonth, currentYear, monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { PlanPage } from "./-components/plan-page.tsx";

// Plans (DESIGN.md, Plans): planned operations, a month's budget by category, or the year's budget
// as a table. The view, the budget's month and side, the table's year, and the plan open in the
// editor are in the URL. Without them: the planned operations, this month, this year.
export const Route = createFileRoute("/(app)/plan/")({
  validateSearch: z.object({
    view: z.enum(["budget", "year"]).optional().catch(undefined),
    month: monthSchema.optional().catch(undefined),
    kind: z.enum(["income"]).optional().catch(undefined),
    year: z.number().int().min(1970).max(2100).optional().catch(undefined),
    /** A reminder id, or `new`. */
    open: z.string().optional().catch(undefined),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title:
          search.view === "budget"
            ? documentTitle(
                m.nav_plan(),
                m.plan_budget(),
                search.kind === "income" ? m.overview_income() : m.overview_expenses(),
                formatMonth(search.month ?? currentMonth(), getLocale()),
              )
            : search.view === "year"
              ? documentTitle(m.nav_plan(), m.plan_year(), String(search.year ?? currentYear()))
              : documentTitle(m.nav_plan(), m.plan_operations()),
      },
    ],
  }),
  component: PlanPage,
});
