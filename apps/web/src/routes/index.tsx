import { createFileRoute, redirect } from "@tanstack/react-router";

import { ensureSessionState } from "#/shared/api/zenmoney/session.ts";

import { LandingPage } from "./-components/landing-page.tsx";

// A reader with nothing on this device gets the landing page. One with a stored token or the demo
// on goes to the month overview.
export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async ({ context }) => {
    const state = await ensureSessionState(context.queryClient).catch(() => "empty" as const);
    if (state !== "empty") throw redirect({ to: "/overview", replace: true });
  },
  component: LandingPage,
});
