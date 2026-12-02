import { Logo } from "#/components/logo.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { m } from "#/shared/i18n/messages.js";

// One quiet column on the page background: the mark, the screen's card, and a footer with the
// language. The design system page is public by URL only; the app does not link to it.
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 py-10">
      <main className="flex w-full max-w-md flex-1 flex-col justify-center gap-5">
        <Logo className="mb-3 h-8 self-start" aria-label={m.app_name()} />
        {children}
      </main>
      <footer className="mt-10 flex w-full max-w-md flex-wrap items-center justify-between gap-4">
        <div className="w-fit">
          <LanguageSwitcher />
        </div>
      </footer>
    </div>
  );
}
