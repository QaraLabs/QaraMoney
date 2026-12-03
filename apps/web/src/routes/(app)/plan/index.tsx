import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "#/lib/format-date.ts";
import { currentMonth, monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { PlanPage } from "./-components/plan-page.tsx";

// Plans (DESIGN.md, Plans): planned operations, or a month's budget by category. The view, the
// budget's month and side, and the plan open in the editor are in the URL. Without them: the
// planned operations.
export const Route = createFileRoute("/(app)/plan/")({
  validateSearch: z.object({
    view: z.enum(["budget"]).optional().catch(undefined),
    month: monthSchema.optional().catch(undefined),
    kind: z.enum(["income"]).optional().catch(undefined),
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
            : documentTitle(m.nav_plan(), m.plan_operations()),
      },
    ],
  }),
  component: PlanPage,
});
