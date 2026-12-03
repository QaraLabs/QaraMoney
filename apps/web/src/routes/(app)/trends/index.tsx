import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { m } from "#/shared/i18n/messages.js";

import { TrendsPage } from "./-components/trends-page.tsx";
import { TREND_RANGES } from "./-lib/trends.ts";

// Trends (DESIGN.md, Trends): the range is in the URL, so a view can be shared and comes back on
// reload. Without it: a year.
export const Route = createFileRoute("/(app)/trends/")({
  validateSearch: z.object({
    range: z.enum(TREND_RANGES).optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: `${m.nav_trends()} · ${m.app_name()}` }] }),
  component: TrendsPage,
});
