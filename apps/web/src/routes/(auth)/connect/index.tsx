import { createFileRoute } from "@tanstack/react-router";

import { m } from "#/shared/i18n/messages.js";

import { ConnectPage } from "./-components/connect-page.tsx";

export const Route = createFileRoute("/(auth)/connect/")({
  head: () => ({ meta: [{ title: `${m.connect_title()} · ${m.app_name()}` }] }),
  component: ConnectPage,
});
