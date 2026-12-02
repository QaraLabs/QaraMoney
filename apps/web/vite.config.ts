import { readFileSync } from "node:fs";
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { paraglideVitePlugin } from "@inlang/paraglide-js";
import { defineConfig, lazyPlugins } from "vite-plus";
import { devtools } from "@tanstack/devtools-vite";

import { tanstackStart } from "@tanstack/react-start/plugin/vite";

import viteReact from "@vitejs/plugin-react";
import { z } from "zod";
import tailwindcss from "@tailwindcss/vite";

// The app is served from a sub-path on GitHub Pages (`/QaraMoney/`), so CI sets BASE_PATH.
// Start derives the router basepath from Vite's `base`, so one value moves assets and routes.
const base = process.env.BASE_PATH ?? "/";

const clientOutDir = fileURLToPath(new URL("dist/client/", import.meta.url));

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
            await writeFile(`${clientOutDir}404.html`, html);
          },
        },
      },
      // Only the shell is prerendered. Discovered static routes would otherwise be
      // server-rendered into their own HTML files.
      prerender: { autoStaticPathsDiscovery: false },
    }),
    viteReact(),
  ]),
  run: {
    tasks: {
      // Vite Task neither passes nor fingerprints unlisted env vars, so BASE_PATH is declared
      // here. Otherwise a cached root-path build would be replayed for a Pages build.
      build: { command: "vp build", cache: { env: ["BASE_PATH"] } },
    },
  },
});

export default config;
