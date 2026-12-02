import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { monthSchema } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import { OverviewPage } from "./-components/overview-page.tsx";

// The month on show is in the URL; without one, the current month.
export const Route = createFileRoute("/(app)/overview/")({
  validateSearch: z.object({ month: monthSchema.optional().catch(undefined) }),
  head: () => ({ meta: [{ title: `${m.nav_overview()} · ${m.app_name()}` }] }),
  component: OverviewPage,
});
