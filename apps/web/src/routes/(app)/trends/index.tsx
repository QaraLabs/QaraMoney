import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { documentTitle } from "#/lib/document-title.ts";
import { m } from "#/shared/i18n/messages.js";

import { TrendsPage } from "./-components/trends-page.tsx";
import { TREND_RANGES } from "./-lib/view.ts";

// Trends (DESIGN.md, Trends): the range is in the URL, so a view can be shared and comes back on
// reload. Without it: a year.
export const Route = createFileRoute("/(app)/trends/")({
  validateSearch: z.object({
    range: z.enum(TREND_RANGES).optional().catch(undefined),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          m.nav_trends(),
          { "1Y": m.period_1y, "3Y": m.period_3y, All: m.period_all }[search.range ?? "1Y"](),
        ),
      },
    ],
  }),
  component: TrendsPage,
});
