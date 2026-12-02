import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import { ANALYTICS_TABS, AnalyticsPage, BREAKDOWN_CHARTS } from "./-components/analytics-page.tsx";
import { TREND_RANGES } from "./-lib/trends.ts";

// The tab and every choice on it are in the URL, so a view can be shared and comes back on reload.
// Without them: the Breakdown of this month's expenses by category as a donut; Trends over a year.
export const Route = createFileRoute("/(app)/analytics/")({
  validateSearch: z.object({
    tab: z.enum(ANALYTICS_TABS).optional().catch(undefined),
    month: monthSchema.optional().catch(undefined),
    kind: z.enum(["expense", "income"]).optional().catch(undefined),
    by: z.enum(["category", "payee"]).optional().catch(undefined),
    chart: z.enum(BREAKDOWN_CHARTS).optional().catch(undefined),
    range: z.enum(TREND_RANGES).optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: `${m.nav_analytics()} · ${m.app_name()}` }] }),
  component: AnalyticsPage,
});
