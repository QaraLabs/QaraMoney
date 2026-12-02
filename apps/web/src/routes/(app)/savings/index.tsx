import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { m } from "#/shared/i18n/messages.js";

import { GROWTH_VIEWS } from "./-components/growth-chart.tsx";
import { SavingsPage } from "./-components/savings-page.tsx";
import { SAVINGS_PERIODS, WATERFALL_KINDS } from "./-lib/savings.ts";

// The period, the display currency (its code), the growth chart's split and the opened waterfall
// bar are in the URL, so a view can be shared and comes back on reload. Without them: a year, in
// the main currency, as one total.
export const Route = createFileRoute("/(app)/savings/")({
  validateSearch: z.object({
    period: z.enum(SAVINGS_PERIODS).optional().catch(undefined),
    currency: z
      .string()
      .regex(/^[A-Za-z0-9]{2,10}$/)
      .optional()
      .catch(undefined),
    view: z.enum(GROWTH_VIEWS).optional().catch(undefined),
    bucket: z.enum(WATERFALL_KINDS).optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: `${m.nav_savings()} · ${m.app_name()}` }] }),
  component: SavingsPage,
});
