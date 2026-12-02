import { createFileRoute, redirect } from "@tanstack/react-router";

// The app opens on the month overview; the session gate on the app routes sends a reader without
// an open session to connect or unlock first.
export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/overview", replace: true });
  },
});
