import { Logo } from "#/components/logo.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { m } from "#/shared/i18n/messages.js";

// One quiet column on the page background: the mark, the screen's card, and a footer with the
// language on the left and the theme on the right, two compact menus that fit one row at 320px.
// The mark leads back to the landing page, a full page load since the worker renders it. The
// design system page is public by URL only; the app does not link to it.
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 py-10">
      <main className="flex w-full max-w-md flex-1 flex-col justify-center gap-5">
        <a href="/" className="mb-3 self-start rounded-md">
          <Logo className="h-8" aria-label={m.app_name()} />
        </a>
        {children}
      </main>
      <footer className="mt-10 flex w-full max-w-md items-center justify-between gap-2">
        {/* Pulled out by their padding, so their text lines up with the column's edges. */}
        <LanguageSwitcher variant="menu" className="-ml-3" />
        <ThemeSwitcher variant="menu" className="-mr-3" />
      </footer>
    </div>
  );
}
