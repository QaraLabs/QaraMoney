import { createFileRoute, redirect, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";

import { ShellSkeleton } from "#/components/boot-skeleton.tsx";
import { rememberBootScreen } from "#/lib/boot.ts";
import { ensureSessionState, useSession } from "#/shared/api/zenmoney/session.ts";

import { AppShell } from "./-components/app-shell.tsx";

// The app behind the session gate: no vault sends the reader to connect, a locked one to unlock,
// and an open session (the vault or the demo) gets the shell. Finance data renders in the browser
// only. The selected account lives here, so every screen below filters by it.
export const Route = createFileRoute("/(app)")({
  ssr: false,
  validateSearch: z.object({ account: z.string().min(1).optional().catch(undefined) }),
  beforeLoad: async ({ context, location }) => {
    const state = await ensureSessionState(context.queryClient).catch(() => "empty" as const);
    if (state === "empty" || state === "locked") {
      throw redirect({
        to: state === "empty" ? "/connect" : "/unlock",
        search: { redirect: location.href },
        replace: true,
      });
    }
    rememberBootScreen("app");
  },
  // The skeleton is the frame the page booted with, so there is no flash to smooth over by
  // holding it (the router's default holds a pending component for 500 ms).
  pendingComponent: ShellSkeleton,
  pendingMinMs: 0,
  component: AppRoute,
});

function AppRoute() {
  const state = useSession();
  const navigate = useNavigate();
  const router = useRouter();
  // Locking, leaving the demo, forgetting the data, or another tab doing so closes the session
  // while a screen is open: leave for the matching screen at once.
  useEffect(() => {
    if (state !== "empty" && state !== "locked") return;
    void navigate({
      to: state === "empty" ? "/connect" : "/unlock",
      search: { redirect: state === "locked" ? router.state.location.href : undefined },
      replace: true,
    });
  }, [state, navigate, router]);
  if (state !== "unlocked" && state !== "demo") return <ShellSkeleton />;
  return <AppShell />;
}
