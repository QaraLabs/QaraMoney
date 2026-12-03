import {
  ClientOnly,
  HeadContent,
  Outlet,
  ScriptOnce,
  Scripts,
  createRootRouteWithContext,
} from "@tanstack/react-router";
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { TanStackDevtools } from "@tanstack/react-devtools";
import { useSelector } from "@tanstack/react-store";
import { useEffect } from "react";

import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";

import { BootSkeleton } from "#/components/boot-skeleton.tsx";
import { Toaster } from "#/components/ui/toast.tsx";
import { TooltipProvider } from "#/components/ui/tooltip.tsx";
import { bootScript } from "#/lib/boot.ts";
import { characterKeyShortcuts } from "#/lib/device-preferences.ts";
import { focusModalityScript } from "#/lib/focus-modality.ts";
import { localeAtom } from "#/lib/locale.ts";
import { themeScript } from "#/lib/theme.ts";
import { m } from "#/shared/i18n/messages.js";
import { baseLocale } from "#/shared/i18n/runtime.js";

import appCss from "../styles.css?url";
import interLatin from "@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url";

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
        content: "width=device-width, initial-scale=1, viewport-fit=cover",
      },
      {
        title: m.app_name(),
      },
    ],
    links: [
      {
        rel: "stylesheet",
        href: appCss,
      },
      // Every screen sets Latin text (digits included), so its Inter subset loads with the
      // stylesheet instead of after it.
      {
        rel: "preload",
        href: interLatin,
        as: "font",
        type: "font/woff2",
        crossOrigin: "anonymous",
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
// shell, so React hydrates without a mismatch and no route content is ever prerendered. Until
// then the shell shows the boot skeleton, so the page is never blank while the scripts load.
function RootComponent() {
  const locale = useSelector(localeAtom);
  const characterKeys = useSelector(characterKeyShortcuts.atom);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  // Message functions read the locale when they run, so a component shows a new language only
  // when it renders again, and memoized ones may not. Keying the outlet on the locale remounts
  // every route on a switch. Local UI state resets, which is acceptable for a rare action.
  // Single-key shortcuts (N, /, J, K, [ and ]) can be turned off in Settings (WCAG 2.1.4).
  return (
    <HotkeysProvider suspendCharacterKeys={!characterKeys}>
      <ClientOnly fallback={<BootSkeleton />}>
        <Outlet key={locale} />
      </ClientOnly>
    </HotkeysProvider>
  );
}

function RootDocument({ children }: { children: React.ReactNode }) {
  return (
    // The shell is prerendered once, in the base locale. RootComponent sets the reader's
    // locale after hydration. The theme and boot scripts set the `dark` class and `data-boot`
    // before first paint, so <html> differs from the prerendered markup on purpose.
    <html lang={baseLocale} suppressHydrationWarning>
      <head>
        <HeadContent />
        <ScriptOnce children={themeScript} />
        <ScriptOnce children={bootScript} />
        <ScriptOnce children={focusModalityScript} />
      </head>
      <body>
        {/* The tooltip provider lets neighbouring tooltips skip the hover delay; the toaster
            hosts every toast. */}
        <TooltipProvider>
          <Toaster>{children}</Toaster>
        </TooltipProvider>
        {/* Development only: the Vite plugin strips it from the build. The trigger stays
            hidden so it never sits on the app's own controls (Save, the rail, the bottom bar);
            Ctrl+~ opens the panel. */}
        <TanStackDevtools
          config={{
            triggerHidden: true,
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
