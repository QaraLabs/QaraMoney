import {
  ClientOnly,
  HeadContent,
  Outlet,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";

import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";

import { FluidProvider } from "#/lib/fluid-provider.tsx";

import appCss from "../styles.css?url";

import type { QueryClient } from "@tanstack/react-query";

// Vite's `base`, always with a trailing slash.
const publicBase = import.meta.env.BASE_URL;

interface MyRouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
  head: () => ({
    meta: [
      {
        charSet: "utf-8",
      },
      {
        name: "viewport",
        content: "width=device-width, initial-scale=1",
      },
      {
        title: "QaraMoney",
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Files in `public/` live under the deploy base path. The .ico is for legacy browsers;
      // `sizes` keeps Chrome from preferring it over the SVG.
      { rel: "icon", href: `${publicBase}favicon.ico`, sizes: "32x32" },
      { rel: "icon", href: `${publicBase}icon.svg`, type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: `${publicBase}apple-touch-icon.png` },
      { rel: "manifest", href: `${publicBase}manifest.webmanifest` },
    ],
  }),
  shellComponent: RootDocument,
  component: RootComponent,
});

// The build prerenders only this document as a static shell, and every route renders in the
// browser. Holding the outlet until hydration keeps the client's first render identical to the
// empty shell, so React hydrates without a mismatch and no route content is ever prerendered.
function RootComponent() {
  return (
    <ClientOnly>
      <Outlet />
    </ClientOnly>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body>
        {/* One place for Fluid Functionalism's shape, size and reduced-motion settings. */}
        <FluidProvider shape="rounded" size="default">
          {children}
        </FluidProvider>
        <TanStackDevtools
          config={{
            position: "bottom-right",
          }}
          plugins={[
            {
              name: "Tanstack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
            TanStackQueryDevtools,
          ]}
        />
        <Scripts />
      </body>
    </html>
  );
}
