import { createFileRoute } from "@tanstack/react-router";

import { NotFound } from "./-components/not-found.tsx";

// Any address the app does not have. A splat inside the app's group, so it shows in the shell,
// behind the same session gate as every screen.
export const Route = createFileRoute("/(app)/$/")({
  component: NotFound,
});
