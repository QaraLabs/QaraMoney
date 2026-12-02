import { createFileRoute } from "@tanstack/react-router";

import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { m } from "#/shared/i18n/messages.js";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <div className="p-8">
      <h1 className="text-4xl font-bold">{m.app_name()}</h1>
      <p className="mt-4 text-lg">{m.app_tagline()}</p>
      <p className="mt-2 text-muted-foreground">{m.home_placeholder()}</p>
      <div className="mt-6">
        <LanguageSwitcher />
      </div>
    </div>
  );
}
