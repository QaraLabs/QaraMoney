import { createFileRoute } from "@tanstack/react-router";

import { m } from "#/shared/i18n/messages.js";

import { SettingsPage } from "./-components/settings-page.tsx";

export const Route = createFileRoute("/(app)/settings/")({
  head: () => ({ meta: [{ title: `${m.nav_settings()} · ${m.app_name()}` }] }),
  component: SettingsPage,
});
