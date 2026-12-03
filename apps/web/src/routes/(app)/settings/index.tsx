import { createFileRoute } from "@tanstack/react-router";

import { documentTitle } from "#/lib/document-title.ts";
import { m } from "#/shared/i18n/messages.js";

import { SettingsPage } from "./-components/settings-page.tsx";

export const Route = createFileRoute("/(app)/settings/")({
  head: () => ({ meta: [{ title: documentTitle(m.nav_settings()) }] }),
  component: SettingsPage,
});
