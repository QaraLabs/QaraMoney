import { StarIcon } from "@phosphor-icons/react";
import { ClientOnly, Link } from "@tanstack/react-router";
import { cn } from "cn";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { m } from "#/shared/i18n/messages.js";

import { LandingShot } from "./landing-shot.tsx";

const REPOSITORY = "https://github.com/QaraLabs/QaraMoney";

// The first screen for a reader with nothing on this device (design: `Track · Landing` in
// design/qaramoney.pen): what the app is in one line, connecting or the demo, then the app itself
// on the demo's screenshots, each with a line under its name. A reader with a stored token or the
// demo on never sees it (the `/` route sends them on). The page holds still: no entrance
// animations.
export function LandingPage() {
  const features = [
    {
      shot: "savings",
      title: m.landing_savings_title(),
      text: m.landing_savings_text(),
    },
    {
      shot: "breakdown",
      title: m.landing_breakdown_title(),
      text: m.landing_breakdown_text(),
    },
    { shot: "trends", title: m.landing_trends_title(), text: m.landing_trends_text() },
    {
      shot: "transactions",
      title: m.landing_transactions_title(),
      text: m.landing_transactions_text(),
    },
  ] as const;

  return (
    <div className="min-h-dvh bg-background">
      <header>
        <Column className="flex h-18 items-center justify-between gap-4">
          <a href="/" className="flex items-center gap-2.5 rounded-md">
            <Logo className="h-5.5" aria-label={m.app_name()} />
            <span className="type-title max-sm:hidden" aria-hidden>
              {m.app_name()}
            </span>
          </a>
          {/* Pulled out by its padding on the right, so the GitHub link's text lines up with the
              column's edge. The switchers show this browser's choices, which the server does not
              know, so they render once the page is hydrated. */}
          <div className="-mr-3 flex items-center gap-1">
            <ClientOnly>
              <LanguageSwitcher variant="menu" />
              <ThemeSwitcher variant="menu" />
            </ClientOnly>
            <Button
              variant="quiet"
              size="sm"
              className="max-sm:hidden"
              render={<a href={REPOSITORY} target="_blank" rel="noreferrer" />}
              nativeButton={false}
            >
              <StarIcon weight="fill" data-icon="inline-start" className="text-savings" />
              {m.landing_nav_github()}
            </Button>
          </div>
        </Column>
      </header>

      <main className="pb-24 sm:pb-40">
        <section className="pt-12 sm:pt-24">
          <Column className="flex flex-col items-start gap-6">
            <h1 className="max-w-3xl text-[clamp(40px,4.4vw+8px,72px)] leading-[1.02] font-medium tracking-[-0.035em] text-balance">
              {m.landing_title()}
            </h1>
            <p className="max-w-xl text-lg/relaxed text-pretty text-muted-foreground">
              {m.landing_lead()}
            </p>
            <div className="flex flex-wrap gap-3 pt-2 max-sm:w-full max-sm:flex-col max-sm:*:w-full">
              <ConnectButton size="lg" />
              <DemoButton size="lg" />
            </div>
          </Column>
          <Column
            role="img"
            aria-label={m.landing_hero_alt()}
            className="relative mt-16 pb-8 sm:mt-20 sm:pb-16"
          >
            {/* The laptop window with the phone overlapping its right edge; on a phone screen,
                where the laptop would be too small to read, only the phone. */}
            <div className="overflow-hidden rounded-2xl border border-border shadow-2xl max-sm:hidden sm:w-[88%]">
              <LandingShot name="overview" />
            </div>
            <div className="mx-auto w-[72%] rounded-[2.75rem] border border-outline-strong bg-surface-raised p-1.5 shadow-2xl sm:absolute sm:right-8 sm:bottom-0 sm:w-[24%]">
              {/* The screen keeps clear of the rounded corners, as a phone's safe areas do, so
                  neither the title nor the tab bar runs into the curve. */}
              <div className="overflow-hidden rounded-[2.4rem] bg-background pt-8 pb-4">
                <LandingShot name="phone" />
              </div>
            </div>
          </Column>
        </section>

        <Column className="flex flex-col gap-20 pt-24 sm:gap-32 sm:pt-40">
          {/* Text and screenshot swap sides from row to row. */}
          {features.map((f, i) => (
            <Feature key={f.shot} title={f.title} text={f.text} flipped={i % 2 === 1}>
              <LandingShot name={f.shot} />
            </Feature>
          ))}
        </Column>
      </main>

      <footer className="border-t border-border">
        <Column className="flex flex-wrap items-center justify-between gap-4 py-8">
          <div className="flex flex-col gap-1">
            <p className="type-label">{m.app_name()}</p>
            <p className="type-label font-normal text-muted-foreground">
              {m.landing_footer_note()}
            </p>
          </div>
        </Column>
      </footer>
    </div>
  );
}

// The page's column: 1200px on a laptop, with the gutter shrinking on smaller screens.
function Column({ className, ...props }: React.ComponentProps<"div">) {
  return <div className={cn("mx-auto w-full max-w-300 px-4 sm:px-8", className)} {...props} />;
}

// One feature: its name and a line, beside the screenshot that shows it; `flipped` puts the
// screenshot on the left. On a phone the text always comes first.
function Feature({
  title,
  text,
  flipped = false,
  children,
}: {
  title: string;
  text: string;
  flipped?: boolean;
  children: React.ReactNode;
}) {
  return (
    <article
      className={cn(
        "grid items-center gap-6 md:gap-16",
        flipped ? "md:grid-cols-[2fr_1fr]" : "md:grid-cols-[1fr_2fr]",
      )}
    >
      <div className={cn("flex flex-col gap-2", flipped && "md:order-last")}>
        <h2 className="text-2xl leading-tight font-medium tracking-tight">{title}</h2>
        <p className="type-body text-pretty text-muted-foreground">{text}</p>
      </div>
      {children}
    </article>
  );
}

function ConnectButton({ size }: { size: "sm" | "lg" }) {
  return (
    <Button size={size} render={<Link to="/connect" />} nativeButton={false}>
      {m.landing_connect()}
    </Button>
  );
}

function DemoButton({ size }: { size: "sm" | "lg" }) {
  return (
    <Button size={size} variant="secondary" render={<Link to="/demo" />} nativeButton={false}>
      {m.connect_demo()}
    </Button>
  );
}
