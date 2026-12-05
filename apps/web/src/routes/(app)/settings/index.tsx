import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { periodSearchSchema } from "#/lib/period.ts";
import { m } from "#/shared/i18n/messages.js";

import { SettingsPage } from "./-components/settings-page.tsx";

// The export's period is in the URL (`lib/period.ts`); without it, all time.
export const Route = createFileRoute("/(app)/settings/")({
  validateSearch: z.object(periodSearchSchema),
  head: () => ({ meta: [{ title: documentTitle(m.nav_settings()) }] }),
  component: SettingsPage,
});
