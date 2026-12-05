import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { formatMonth } from "#/lib/format-date.ts";
import { currentMonth, monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";
import { getLocale } from "#/shared/i18n/runtime.js";

import { TransactionsPage } from "./-components/transactions-page.tsx";

// Everything a reader would share or come back to is in the URL: the month (or all of them), the
// search text with its filters, the Summary pane, and the open transaction ("new" for a new one, `copy` to start from another).
export const Route = createFileRoute("/(app)/transactions/")({
  validateSearch: z.object({
    month: z.catch(z.optional(z.union([monthSchema, z.literal("all")])), undefined),
    q: z.catch(z.optional(z.string()), undefined),
    open: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
    copy: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
    // the Summary pane beside the list, while no transaction is open
    summary: z.catch(z.optional(z.boolean()), undefined),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          search.open && (search.open === "new" ? m.editor_title_new() : m.editor_title_edit()),
          m.nav_transactions(),
          search.month === "all"
            ? m.title_all_months()
            : formatMonth(search.month ?? currentMonth(), getLocale()),
          search.q && m.title_search({ query: search.q }),
        ),
      },
    ],
  }),
  component: TransactionsPage,
});
