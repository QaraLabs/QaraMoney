import {
  ArrowSquareOutIcon,
  ChartLineIcon,
  CodeIcon,
  LockKeyIcon,
  PiggyBankIcon,
} from "@phosphor-icons/react";
import { Link, useNavigate } from "@tanstack/react-router";

import { IconChip } from "#/components/icon-chip.tsx";
import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardDescription, CardTitle } from "#/components/ui/card.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { useStartDemo } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

const REPOSITORY = "https://github.com/QaraLabs/QaraMoney";

// The first screen for a reader with nothing on this device: what the app is, then connecting or
// the demo. A reader with a stored token or the demo on never sees it (the `/` route sends them on).
export function LandingPage() {
  const demo = useStartDemo();
  const navigate = useNavigate();
  const features = [
    { icon: <LockKeyIcon />, title: m.landing_private_title(), text: m.landing_private_text() },
    { icon: <PiggyBankIcon />, title: m.landing_savings_title(), text: m.landing_savings_text() },
    { icon: <ChartLineIcon />, title: m.landing_trends_title(), text: m.landing_trends_text() },
    { icon: <CodeIcon />, title: m.landing_open_title(), text: m.landing_open_text() },
  ];

  return (
    <div className="flex min-h-dvh flex-col items-center bg-background px-4 py-10">
      <main className="flex w-full max-w-3xl flex-1 flex-col justify-center gap-10">
        <Logo className="h-8 self-start" aria-label={m.app_name()} />
        <section className="flex flex-col gap-4">
          <h1 className="type-display">{m.landing_title()}</h1>
          <p className="max-w-xl type-body text-muted-foreground">{m.landing_lead()}</p>
          <div className="flex flex-wrap gap-2 max-sm:flex-col max-sm:*:w-full">
            <Button size="lg" render={<Link to="/connect" />} nativeButton={false}>
              {m.connect_title()}
            </Button>
            <Button
              size="lg"
              variant="secondary"
              disabled={demo.isPending}
              onClick={() =>
                demo.mutate(undefined, {
                  onSuccess: () => void navigate({ to: "/overview", replace: true }),
                })
              }
            >
              {demo.isPending && <Spinner data-icon="inline-start" />}
              {m.connect_demo()}
            </Button>
          </div>
        </section>
        <ul className="grid gap-3 sm:grid-cols-2">
          {features.map((f) => (
            <li key={f.title}>
              <Card className="h-full">
                <CardContent className="flex flex-col gap-3">
                  <IconChip tone="savings">{f.icon}</IconChip>
                  <CardTitle>{f.title}</CardTitle>
                  <CardDescription>{f.text}</CardDescription>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      </main>
      <footer className="mt-10 flex w-full max-w-3xl flex-wrap items-center justify-between gap-2">
        {/* Pulled out by their padding, so their text lines up with the column's edges. */}
        <LanguageSwitcher variant="menu" className="-ml-3" />
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            render={<a href={REPOSITORY} target="_blank" rel="noreferrer" />}
            nativeButton={false}
          >
            {m.settings_source()}
            <ArrowSquareOutIcon data-icon="inline-end" />
          </Button>
          <ThemeSwitcher variant="menu" className="-mr-3" />
        </div>
      </footer>
    </div>
  );
}
