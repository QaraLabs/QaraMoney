import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { documentTitle } from "#/lib/document-title.ts";
import { m } from "#/shared/i18n/messages.js";

import { SavingsPage } from "./-components/savings-page.tsx";
import { GROWTH_VIEWS, periodLabel, SAVINGS_PERIODS, WATERFALL_KINDS } from "./-lib/view.ts";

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
  head: ({ match: { search } }) => ({
    meta: [{ title: documentTitle(m.nav_savings(), periodLabel(search.period ?? "1Y")) }],
  }),
  component: SavingsPage,
});
