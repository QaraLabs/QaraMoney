import { createFileRoute } from "@tanstack/react-router";

import { DesignSystemPage } from "./-components/page.tsx";

// The kit's reference page. Public, outside the session gate; the router splits it
// into its own chunk, loaded only when someone opens /design-system.
export const Route = createFileRoute("/design-system/")({
  head: () => ({ meta: [{ title: "Design system · QaraMoney" }] }),
  component: DesignSystemPage,
});
