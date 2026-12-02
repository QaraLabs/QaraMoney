import { Link, createFileRoute } from "@tanstack/react-router";

import { Button } from "#/components/ui/button.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { m } from "#/shared/i18n/messages.js";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-12">
      <div className="flex flex-col gap-2">
        <h1 className="type-display">{m.app_name()}</h1>
        <p className="type-title">{m.app_tagline()}</p>
        <p className="text-muted-foreground">{m.home_placeholder()}</p>
      </div>
      <div className="flex flex-col gap-3">
        <LanguageSwitcher />
        <ThemeSwitcher />
      </div>
      <div>
        <Button variant="tertiary" render={<Link to="/design-system" />}>
          {m.home_design_system_link()}
        </Button>
      </div>
    </main>
  );
}
