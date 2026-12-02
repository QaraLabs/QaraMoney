import { createFileRoute, redirect } from "@tanstack/react-router";

import { m } from "#/shared/i18n/messages.js";

import { ConnectPage } from "./-components/connect-page.tsx";

export const Route = createFileRoute("/(auth)/connect/")({
  head: () => ({ meta: [{ title: `${m.connect_title()} · ${m.app_name()}` }] }),
  // A device that already holds data unlocks it instead; connecting again would replace it.
  beforeLoad: ({ context, search }) => {
    if (context.sessionState === "locked") {
      throw redirect({ to: "/unlock", search: { redirect: search.redirect }, replace: true });
    }
  },
  component: ConnectPage,
});
