import { Link } from "@tanstack/react-router";

import { Logo } from "#/components/logo.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { m } from "#/shared/i18n/messages.js";

// One quiet column on the page background: the mark, the screen's card, and a footer with the
// language and the public design system page.
export function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 py-10">
      <main className="flex w-full max-w-md flex-1 flex-col justify-center gap-6">
        <Logo className="h-7 self-start" aria-label={m.app_name()} />
        {children}
      </main>
      <footer className="mt-10 flex w-full max-w-md flex-wrap items-center justify-between gap-4">
        <div className="w-fit">
          <LanguageSwitcher />
        </div>
        <Link
          to="/design-system"
          className="rounded-md type-label font-normal text-muted-foreground underline-offset-4 outline-none hover:text-foreground hover:underline focus-visible:ring-1 focus-visible:ring-ring"
        >
          {m.design_system_link()}
        </Link>
      </footer>
    </div>
  );
}
