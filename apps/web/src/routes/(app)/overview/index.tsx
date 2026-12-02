import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import { OverviewPage } from "./-components/overview-page.tsx";

// The month on show and a day picked on its chart are in the URL; without a month, the current one.
export const Route = createFileRoute("/(app)/overview/")({
  validateSearch: z.object({
    month: monthSchema.optional().catch(undefined),
    // a day picked on the spending chart: the list shows its transactions
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
  }),
  head: () => ({ meta: [{ title: `${m.nav_overview()} · ${m.app_name()}` }] }),
  component: OverviewPage,
});
