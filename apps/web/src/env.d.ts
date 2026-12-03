interface ImportMetaEnv {
  /** The app's version from package.json, set at build time in vite.config.ts. */
  readonly APP_VERSION: string;
  /** The receipt relay (apps/api), such as https://api.example.dev; unset in a build without one. */
  readonly VITE_API_URL?: string;
}
