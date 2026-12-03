import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { documentTitle } from "#/lib/document-title.ts";
import { formatDate, formatMonth } from "#/lib/format-date.ts";
import { currentMonth, monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { OverviewPage } from "./-components/overview-page.tsx";

// The month on show, a day picked on its chart and the transaction search are in the URL; without
// a month, the current one.
export const Route = createFileRoute("/(app)/overview/")({
  validateSearch: z.object({
    month: monthSchema.optional().catch(undefined),
    // a day picked on the spending chart: the list shows its transactions
    day: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
    // the search over the month's list, as on Transactions (DESIGN.md, Transaction search)
    // the last day of a range dragged on the chart; `day` is its first
    to: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .optional()
      .catch(undefined),
    q: z.string().optional().catch(undefined),
    // a transaction from the list, open in the editor over the Overview
    open: z.string().min(1).optional().catch(undefined),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          search.open && m.editor_title_edit(),
          m.nav_overview(),
          search.day
            ? search.to
              ? `${formatDate(search.day, getLocale())} – ${formatDate(search.to, getLocale())}`
              : formatDate(search.day, getLocale())
            : formatMonth(search.month ?? currentMonth(), getLocale()),
        ),
      },
    ],
  }),
  component: OverviewPage,
});
