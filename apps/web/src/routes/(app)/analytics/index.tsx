import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";

import { monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import { TREND_RANGES } from "../trends/-lib/trends.ts";
import { BreakdownPage } from "./-components/breakdown-page.tsx";
import { BREAKDOWN_CHARTS, BREAKDOWN_GROUPINGS, BREAKDOWN_KINDS } from "./-lib/view.ts";

// Breakdown (DESIGN.md, Breakdown): every choice on it is in the URL, so a view can be shared and
// comes back on reload. Without them: this month's expenses by category as a donut.
//
// Breakdown and Trends were once tabs of one Analytics page, `?tab=trends`. Such a link still
// opens Trends, with its range and the selected account; `tab` is read only for that.
export const Route = createFileRoute("/(app)/analytics/")({
  validateSearch: z.object({
    month: monthSchema.optional().catch(undefined),
    kind: z.enum(BREAKDOWN_KINDS).optional().catch(undefined),
    by: z.enum(BREAKDOWN_GROUPINGS).optional().catch(undefined),
    chart: z.enum(BREAKDOWN_CHARTS).optional().catch(undefined),
    tab: z.enum(["breakdown", "trends"]).optional().catch(undefined),
    range: z.enum(TREND_RANGES).optional().catch(undefined),
  }),
  beforeLoad: ({ search }) => {
    if (search.tab === "trends")
      throw redirect({
        to: "/trends",
        search: { account: search.account, range: search.range },
        replace: true,
      });
    if (search.tab !== undefined || search.range !== undefined)
      throw redirect({
        to: "/analytics",
        search: { ...search, tab: undefined, range: undefined },
        replace: true,
      });
  },
  head: () => ({ meta: [{ title: `${m.nav_breakdown()} · ${m.app_name()}` }] }),
  component: BreakdownPage,
});
