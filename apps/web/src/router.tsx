import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

import { QueryClientProvider } from "@tanstack/react-query";

import { getContext } from "./integrations/tanstack-query/root-provider";
import { localeAtom } from "./lib/locale";
import { createAppHistory } from "./lib/navigation";

export function getRouter() {
  const context = getContext();

  // Whether the navigation being rendered moved to another screen (not just its search params).
  let screenChanged = true;

  const router = createTanStackRouter({
    routeTree,
    context,
    // the push, replace and back policy of lib/navigation.ts; the server keeps a memory history
    history: typeof window === "undefined" ? undefined : createAppHistory(),
    // Scroll positions are kept per history entry, so Back and Forward return each scroller (the
    // screen's Page, the transaction list, the accounts panel) to where that entry left it. A
    // screen reached anew starts at the top; a change of its own search params (a filter, the
    // month, an opened detail) leaves the page where it is.
    scrollRestoration: true,
    scrollToTopSelectors: [
      () => (screenChanged ? document.querySelector("[data-slot=page]") : null),
    ],
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    // App pages never render on the server, so there is no query state to dehydrate; the router
    // only provides the client to the hooks.
    Wrap: ({ children }) => (
      <QueryClientProvider client={context.queryClient}>{children}</QueryClientProvider>
    ),
  });
  router.subscribe("onBeforeLoad", (event) => {
    screenChanged = event.pathChanged;
  });
  // The routes' `head` writes the page title in the reader's language: a switch writes it again.
  let titled = localeAtom.get();
  localeAtom.subscribe((locale) => {
    if (locale === titled) return;
    titled = locale;
    void router.invalidate();
  });

  return router;
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
