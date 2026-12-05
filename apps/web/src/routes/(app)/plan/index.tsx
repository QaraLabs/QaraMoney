import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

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
    view: z.catch(z.optional(z.enum(["budget", "year"])), undefined),
    month: z.catch(z.optional(monthSchema), undefined),
    kind: z.catch(z.optional(z.enum(["income"])), undefined),
    year: z.catch(z.optional(z.int().check(z.minimum(1970), z.maximum(2100))), undefined),
    /** A reminder id, or `new`. */
    open: z.catch(z.optional(z.string()), undefined),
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
