import { createFileRoute, redirect } from "@tanstack/react-router";

import { m } from "#/shared/i18n/messages.js";

import { UnlockPage } from "./-components/unlock-page.tsx";

export const Route = createFileRoute("/(auth)/unlock/")({
  head: () => ({ meta: [{ title: `${m.unlock_title()} · ${m.app_name()}` }] }),
  // Nothing on this device to unlock: connect instead.
  beforeLoad: ({ context, search }) => {
    if (context.sessionState === "empty") {
      throw redirect({ to: "/connect", search: { redirect: search.redirect }, replace: true });
    }
  },
  component: UnlockPage,
});
