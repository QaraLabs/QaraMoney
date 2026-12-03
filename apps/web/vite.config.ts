import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { defineConfig, lazyPlugins, type Plugin } from "vite-plus";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackStart } from "@tanstack/react-start/plugin/vite";

import viteReact from "@vitejs/plugin-react";
import { z } from "zod";
import tailwindcss from "@tailwindcss/vite";

// BASE_PATH serves the app from a sub-path, such as a GitHub Pages project site (`/QaraMoney/`).
// Start derives the router basepath from Vite's `base`, so one value moves assets and routes.
const base = process.env.BASE_PATH ?? "/";

const clientOutDir = fileURLToPath(new URL("dist/client/", import.meta.url));

// The prerendered shell is the same page for every URL, so the framework preloads only the code
// every screen needs; a screen's own code would load only once that code has run and matched the
// route, a full round trip later. The client build records, per screen, the chunks its route
// components need beyond the entry, and the shell gets a head script that preloads those of the
// screen this reader will get: the URL's for the app, else connect or unlock (`data-boot`, set by
// `bootScript` in src/lib/boot.ts just before).
const screenChunks = new Map<string, string[]>();

function screenPreloads(): Plugin {
  return {
    name: "qaramoney:screen-preloads",
    apply: "build",
    applyToEnvironment: (environment) => environment.name === "client",
    generateBundle(_, bundle) {
      const chunks = new Map(
        Object.values(bundle).flatMap((c) =>
          c.type === "chunk" ? [[c.fileName, c] as const] : [],
        ),
      );
      const closure = (file: string, seen = new Set<string>()): Set<string> => {
        if (seen.has(file)) return seen;
        seen.add(file);
        for (const imported of chunks.get(file)?.imports ?? []) closure(imported, seen);
        return seen;
      };
      const initial = new Set<string>();
      for (const chunk of chunks.values()) if (chunk.isEntry) closure(chunk.fileName, initial);
      const byRoute = new Map<string, string[]>();
      for (const chunk of chunks.values()) {
        // `(app)/overview/index` or `(app)/route`, from the route component's split chunk
        const route = chunk.facadeModuleId?.match(/\/routes\/(.+)\.tsx\?tsr-split=component$/)?.[1];
        if (route)
          byRoute.set(
            route,
            [...closure(chunk.fileName)].filter((f) => !initial.has(f)),
          );
      }
      screenChunks.clear();
      for (const [route, files] of byRoute) {
        const leaf = route.match(/^\((app|auth)\)\/([^/]+)\/index$/);
        if (!leaf) continue;
        const layout = byRoute.get(`(${leaf[1]})/route`) ?? [];
        // the app's screens by their path, the sign-in screens by their `data-boot` name
        const key = leaf[1] === "app" ? `/${leaf[2]}` : leaf[2];
        screenChunks.set(key, [...new Set([...layout, ...files])]);
      }
    },
  };
}

function screenPreloadScript(): string {
  const screens = Object.fromEntries(screenChunks);
  // `/` redirects to the overview
  return `<script>(function () {
  var screens = ${JSON.stringify(screens)};
  var boot = document.documentElement.dataset.boot;
  var key = boot === "app" ? location.pathname.slice(${base.length - 1}).replace(/[/]+$/, "") || "/overview" : boot;
  (screens[key] || []).forEach(function (file) {
    var link = document.createElement("link");
    link.rel = "modulepreload";
    link.href = ${JSON.stringify(base)} + file;
    document.head.appendChild(link);
  });
})();</script>`;
}

// Settings shows the version of the build.
const { version } = z
  .object({ version: z.string() })
  .parse(JSON.parse(readFileSync(new URL("package.json", import.meta.url), "utf8")));

const config = defineConfig({
  base,
  define: { "import.meta.env.APP_VERSION": JSON.stringify(version) },
  resolve: { tsconfigPaths: true },
  plugins: lazyPlugins(() => [
    // The devtools mirror the browser console into the dev server's terminal and back. Off: it
    // would copy whatever the app logs (finance data included) out of the browser, and the two
    // mirrors echo each other, so one logged error grew the dev log by gigabytes.
    devtools({ consolePiping: { enabled: false } }),
    // Compiles messages into src/shared/i18n. Options live in project.inlang/paraglide.config.ts,
    // which the `prepare` compile reads too.
    paraglideVitePlugin({ project: "./project.inlang" }),
    tailwindcss(),
    tanstackStart({
      // There is no server at runtime. The build prerenders one HTML shell and every route
      // renders in the browser, so finance data never passes through server rendering.
      spa: {
        enabled: true,
        prerender: {
          outputPath: "/index",
          // Static hosts serve 404.html for unknown paths. Writing the shell there too lets a
          // deep link such as /QaraMoney/transactions boot the app and route on the client.
          onSuccess: async ({ html }) => {
            const shell = html.replace("</head>", `${screenPreloadScript()}</head>`);
            await writeFile(`${clientOutDir}index.html`, shell);
            await writeFile(`${clientOutDir}404.html`, shell);
          },
        },
      },
      // Only the shell is prerendered. Discovered static routes would otherwise be
      // server-rendered into their own HTML files.
      prerender: { autoStaticPathsDiscovery: false },
    }),
    viteReact(),
    screenPreloads(),
  ]),
  run: {
    tasks: {
      // Vite Task neither passes nor fingerprints unlisted env vars, so they are declared here.
      // Otherwise a cached build would be replayed with another base path or relay.
      build: { command: "vp build", cache: { env: ["BASE_PATH", "VITE_API_URL"] } },
    },
  },
});

export default config;
