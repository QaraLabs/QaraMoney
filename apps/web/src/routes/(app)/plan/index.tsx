import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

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
  head: () => ({ meta: [{ title: `${m.nav_plan()} · ${m.app_name()}` }] }),
  component: PlanPage,
});
