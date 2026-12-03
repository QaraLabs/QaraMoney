import { createFileRoute } from "@tanstack/react-router";

import { UiKitPage } from "./-components/page.tsx";

// The kit's reference page. Public, outside the session gate; the router splits it
// into its own chunk, loaded only when someone opens /ui-kit.
export const Route = createFileRoute("/(dev)/ui-kit/")({
  head: () => ({ meta: [{ title: "UI kit · QaraMoney" }] }),
  component: UiKitPage,
});
