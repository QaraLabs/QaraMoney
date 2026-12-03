interface ImportMetaEnv {
  /** The app's version from package.json, set at build time in vite.config.ts. */
  readonly APP_VERSION: string;
}

// The worker's bindings from wrangler.jsonc, for server code. Declared by hand: `wrangler types`
// would also declare the whole Workers runtime, which clashes with the DOM types the app needs.
declare module "cloudflare:workers" {
  export const env: {
    readonly RECEIPT_LIMIT: import("#/routes/api/receipt/-lib/relay.server").RateLimit;
  };
}
