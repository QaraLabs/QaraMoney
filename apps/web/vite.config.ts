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

export default defineConfig({ plugins: [react(), csp] })
