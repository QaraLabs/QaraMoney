import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import { TransactionsPage } from "./-components/transactions-page.tsx";

// Everything a reader would share or come back to is in the URL: the month (or all of them), the
// search text, and the open transaction ("new" for a new one, `copy` to start from another).
export const Route = createFileRoute("/(app)/transactions/")({
  validateSearch: z.object({
    month: z
      .union([monthSchema, z.literal("all")])
      .optional()
      .catch(undefined),
    q: z.string().optional().catch(undefined),
    open: z.string().min(1).optional().catch(undefined),
    copy: z.string().min(1).optional().catch(undefined),
  }),
  head: () => ({ meta: [{ title: `${m.nav_transactions()} · ${m.app_name()}` }] }),
  component: TransactionsPage,
});
