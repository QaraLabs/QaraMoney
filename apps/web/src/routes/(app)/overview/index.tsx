import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { documentTitle } from "#/lib/document-title.ts";
import { formatDate, formatMonth } from "#/lib/format-date.ts";
import { currentMonth, monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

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
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          m.nav_overview(),
          search.day
            ? formatDate(search.day, getLocale())
            : formatMonth(search.month ?? currentMonth(), getLocale()),
        ),
      },
    ],
  }),
  component: OverviewPage,
});
