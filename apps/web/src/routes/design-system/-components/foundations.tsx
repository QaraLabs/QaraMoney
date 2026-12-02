import { cn } from "cn";
import { ArrowLeftRightIcon, HouseIcon, PiggyBankIcon, SettingsIcon } from "lucide-react";

import { Amount } from "#/components/money/amount.tsx";
import { money } from "#/lib/money.ts";

import { KZT } from "./fixtures.ts";
import { ColorPair, Example, Section, Swatch } from "./showcase.tsx";

const pairs = [
  ["Page", "background", "on-surface"],
  ["Surface", "surface", "on-surface"],
  ["Raised", "surface-raised", "on-surface"],
  ["Popover", "popover", "popover-foreground"],
  ["Primary", "primary", "on-primary"],
  ["Secondary text", "surface", "on-surface-variant"],
  ["Faint text (axes, placeholders)", "surface", "on-surface-faint"],
  ["Income", "surface", "income"],
  ["Negative", "surface", "negative"],
  ["Savings", "surface", "savings"],
  ["Transfer", "surface", "transfer"],
  ["Focus ring", "surface", "fluid-accent"],
] as const;

const palette = [
  ["background", "The page"],
  ["surface", "Panels and cards (bg-card, bg-surface)"],
  ["surface-raised", "Hover, selection, chips (bg-surface-raised)"],
  ["outline", "Dividers and field borders (border-border)"],
  ["on-surface", "Text, expenses, primary buttons (text-foreground)"],
  ["on-surface-variant", "Secondary text (text-muted-foreground)"],
  ["on-surface-faint", "Disabled text, placeholders, axes (text-faint)"],
  ["income", "Money earned (text-income)"],
  ["negative", "Negative balance, overspend, destructive (text-negative)"],
  ["savings", "Savings (text-savings)"],
  ["transfer", "Between own accounts (text-transfer)"],
  ["fluid-accent", "Logo gold: focus, selection, switch"],
  ["scrim", "Behind dialogs and sheets (bg-scrim)"],
  ["chart-1", "Series 1: on-surface at 80%"],
  ["chart-2", "Series 2: 55%"],
  ["chart-3", "Series 3: 35%"],
  ["chart-4", "Series 4: 20%"],
] as const;

const typeStyles = [
  ["type-display", "40 / 44, 500, −3%", "The one headline number of a screen", "8 519 200 ₸"],
  ["type-title", "20 / 28, 500, −1.5%", "Screen titles, tile values", "Накопления · Savings"],
  ["type-body", "14 / 20, 400", "Rows, forms, most text", "Остаток на счёте и операции за месяц"],
  ["type-label", "12 / 16, 500", "Column heads, group heads, chips, axes", "Карты и счета"],
] as const;

const radii = [
  ["rounded-md", "6px", "DESIGN sm: menu rows, segmented items"],
  ["rounded-lg", "8px", "DESIGN md: buttons, fields, rows, chips"],
  ["rounded-xl", "12px", "DESIGN lg: surfaces, dialogs, popovers"],
  ["rounded-full", "999px", "DESIGN full: delta pills, icon chips"],
] as const;

const sizes = [
  ["h-row", "44px", "A list row"],
  ["w-rail", "56px", "The navigation rail"],
  ["w-panel", "300px", "The accounts panel"],
  ["w-pane", "400px", "The detail or editor pane"],
] as const;

export function Foundations() {
  return (
    <>
      <Section
        id="color"
        title="Colour roles"
        description="Each surface with its text roles and the contrast measured in this theme. Money colours are for text, a 2px line, or a 12–16% fill."
      >
        <div className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-4">
          {pairs.map(([name, background, foreground]) => (
            <ColorPair key={name} name={name} background={background} foreground={foreground} />
          ))}
        </div>
        <Example title="Palette" caption="DESIGN.md token, then the class a component uses.">
          <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(16rem,1fr))] gap-4">
            {palette.map(([token, use]) => (
              <Swatch key={token} token={token} use={use} />
            ))}
          </div>
        </Example>
      </Section>

      <Section
        id="type"
        title="Typography"
        description="Geist for everything, Geist Mono for identifiers and key caps. Geist has no ₸ and no arrows; the system UI face draws them."
      >
        <div className="flex flex-col overflow-x-auto rounded-xl bg-surface">
          {typeStyles.map(([token, spec, use, sample]) => (
            <div
              key={token}
              className="grid grid-cols-[9rem_10rem_1fr] items-baseline gap-4 border-b border-border px-5 py-4 last:border-b-0 max-md:grid-cols-1 max-md:gap-1"
            >
              <span className="font-mono type-label font-normal">{token}</span>
              <span className="type-label font-normal text-muted-foreground">
                {spec} · {use}
              </span>
              <span className={cn(token, "min-w-0 truncate")}>{sample}</span>
            </div>
          ))}
          <div className="grid grid-cols-[9rem_10rem_1fr] items-baseline gap-4 px-5 py-4 max-md:grid-cols-1 max-md:gap-1">
            <span className="font-mono type-label font-normal">Amount</span>
            <span className="type-label font-normal text-muted-foreground">
              tabular-nums, minor units only when not zero
            </span>
            <span className="flex flex-col">
              <Amount value={money(26320, KZT)} currency={{ shortTitle: "KZT" }} />
              <Amount value={money(1111.11, KZT)} currency={{ shortTitle: "KZT" }} />
            </span>
          </div>
          <div className="grid grid-cols-[9rem_10rem_1fr] items-baseline gap-4 border-t border-border px-5 py-4 max-md:grid-cols-1 max-md:gap-1">
            <span className="font-mono type-label font-normal">font-mono</span>
            <span className="type-label font-normal text-muted-foreground">Identifiers</span>
            <span className="truncate font-mono">KZT 10543 · 2026-12-02 · ₸ → USDT</span>
          </div>
        </div>
        <p className="max-w-prose rounded-xl bg-surface p-5">
          Running text sits at body size in the ink colour, with secondary notes in{" "}
          <span className="text-muted-foreground">muted text</span>. Сумма в тенге:{" "}
          <Amount value={money(26320, KZT)} currency={{ shortTitle: "KZT" }} />, по курсу на 2
          декабря. Sentence case everywhere, no uppercase labels.
        </p>
      </Section>

      <Section id="shape" title="Radius, sizes and elevation">
        <div className="grid gap-4 md:grid-cols-2">
          <Example title="Radius">
            <div className="flex flex-wrap gap-4">
              {radii.map(([cls, value, use]) => (
                <div key={cls} className="flex w-36 flex-col gap-2">
                  <div className={cn(cls, "h-14 bg-surface-raised")} />
                  <span className="font-mono type-label font-normal">
                    {cls} · {value}
                  </span>
                  <span className="type-label font-normal text-muted-foreground">{use}</span>
                </div>
              ))}
            </div>
          </Example>
          <Example
            title="Fixed sizes"
            caption="Spacing tokens, so `h-row` or `w-panel` reads as its role."
          >
            <div className="flex w-full flex-col gap-3">
              {sizes.map(([cls, value, use]) => (
                <div key={cls} className="flex items-center gap-3">
                  <span className="w-20 font-mono type-label font-normal">{cls}</span>
                  <span className="w-12 type-label font-normal text-muted-foreground tabular-nums">
                    {value}
                  </span>
                  <span className="type-label font-normal text-muted-foreground">{use}</span>
                </div>
              ))}
            </div>
          </Example>
          <Example
            title="Elevation"
            stage="page"
            caption="Surfaces are flat: a fill, no shadow. Only floating layers (menus, popovers, dialogs) take Fluid's elevation shadow."
          >
            <div className="flex h-20 w-32 items-end rounded-xl bg-surface p-3 type-label">
              Surface
            </div>
            <div className="flex h-20 w-32 items-end rounded-xl bg-surface-raised p-3 type-label">
              Raised
            </div>
            <div className="flex h-20 w-32 items-end rounded-xl bg-popover p-3 type-label shadow-surface-3">
              Popover
            </div>
            <div className="flex h-20 w-32 items-end rounded-xl bg-surface-5 p-3 type-label shadow-surface-5">
              Dialog
            </div>
          </Example>
          <Example title="Icons" caption="Lucide at 16px in controls, stroke 1.5; ink and muted.">
            <div className="flex items-center gap-4 [&_svg]:size-4">
              <HouseIcon />
              <ArrowLeftRightIcon />
              <PiggyBankIcon />
              <SettingsIcon className="text-muted-foreground" />
              <PiggyBankIcon className="text-savings" />
            </div>
          </Example>
        </div>
      </Section>
    </>
  );
}
