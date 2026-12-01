import { copyFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

// Build-only CSP: no inline or third-party scripts, network only to ZenMoney. Not in dev (React refresh is inline).
const csp: Plugin = {
  name: 'qaramoney-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
          "connect-src https://api.zenmoney.ru https://api.zenmoney.app; base-uri 'none'; form-action 'none'; object-src 'none'",
      },
      injectTo: 'head-prepend',
    },
  ],
}

// GitHub Pages serves 404.html for unknown paths: make it the app so deep links work.
const spaFallback: Plugin = {
  name: 'qaramoney-spa-fallback',
  apply: 'build',
  writeBundle({ dir }) {
    if (dir) copyFileSync(`${dir}/index.html`, `${dir}/404.html`)
  },
}

// BASE_PATH is set by the Pages workflow (`/QaraMoney/`); locally the app is served from `/`.
export default defineConfig({ base: process.env.BASE_PATH ?? '/', plugins: [react(), csp, spaFallback] })
