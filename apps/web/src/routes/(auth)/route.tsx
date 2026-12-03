import { createFileRoute, Outlet, redirect, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { z } from "zod";

import { AuthSkeleton } from "#/components/boot-skeleton.tsx";
import { rememberBootScreen } from "#/lib/boot.ts";
import { ensureSessionState, useSession } from "#/shared/api/zenmoney/session.ts";

import { AuthLayout } from "./-components/auth-layout.tsx";
import { returnToSchema } from "./-lib/return-to.ts";

// Connect and unlock: the screens for a reader without an open session. The session lives in
// IndexedDB, so these render in the browser only.
export const Route = createFileRoute("/(auth)")({
  ssr: false,
  validateSearch: z.object({ redirect: returnToSchema }),
  beforeLoad: async ({ context, search }) => {
    const state = await ensureSessionState(context.queryClient).catch(() => "empty" as const);
    if (state === "unlocked" || state === "demo") {
      throw redirect({ href: search.redirect ?? "/overview", replace: true });
    }
    rememberBootScreen(state === "locked" ? "unlock" : "connect");
    return { sessionState: state };
  },
  // As for the app's skeleton: the page booted with it, so it is not held once the screen is ready.
  pendingComponent: AuthSkeleton,
  pendingMinMs: 0,
  component: AuthRoute,
});

function AuthRoute() {
  const state = useSession();
  const { redirect: returnTo } = Route.useSearch();
  const navigate = useNavigate();

  // Connecting, unlocking or starting the demo opens the session: go where the reader was headed.
  useEffect(() => {
    if (state === "unlocked" || state === "demo") {
      void navigate({ href: returnTo ?? "/overview", replace: true });
    }
  }, [state, returnTo, navigate]);

  return (
    <AuthLayout>
      <Outlet />
    </AuthLayout>
  );
}
