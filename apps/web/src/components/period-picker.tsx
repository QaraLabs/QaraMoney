import { CalendarBlankIcon, CaretDownIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useRef, useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { calendarOptions } from "#/lib/calendar-options.ts";
import { formatDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import {
  formatDateRange,
  isPreset,
  rangeDays,
  type DateRange,
  type Period,
  type PeriodPreset,
} from "#/lib/period.ts";
import { m } from "#/shared/i18n/messages.js";

// The span a screen covers (DESIGN.md, Period picker): one outlined control in the page header
// naming the period ("Past 12 months", "1 Jan – 30 Jun 2026"), at least as wide as the longest
// preset so switching presets never moves its neighbours. It opens the screen's presets beside a
// range calendar: a preset applies at once and closes; on the calendar the first press picks the
// first day and the second the last, which applies. The calendar runs from the first date with
// data to today, Monday first, in the reader's language; two months from `lg`, one below. On a
// phone it opens as a sheet from the bottom, the presets in two columns over one month. The screen owns
// the period (search params, `lib/period.ts`) and resolves it; this shows `range`, the resolved
// dates.
//
//   <PeriodPicker period={period} range={range} presets={PRESETS} first={first} today={today}
//     onPeriodChange={(period) => navigate({ search: periodToSearch(period, "1y") })} />

const CUSTOM = "custom";

function presetLabel(preset: PeriodPreset, today: string): string {
  switch (preset) {
    case "1m":
      return m.period_1m();
    case "3m":
      return m.period_3m();
    case "ytd":
      return m.period_ytd();
    case "1y":
      return m.period_1y();
    case "last-year":
      return m.period_year({ year: String(Number(today.slice(0, 4)) - 1) });
    case "3y":
      return m.period_3y();
    case "all":
      return m.period_all();
  }
}

/** The label a period shows: its preset's name, or the picked days written out. */
function periodLabel(period: Period, range: DateRange, today: string, locale: string): string {
  return isPreset(period) ? presetLabel(period, today) : formatDateRange(range, locale);
}

interface PeriodPickerProps {
  period: Period;
  /** `period` resolved to dates. */
  range: DateRange;
  /** The presets this screen offers, in the order listed. */
  presets: readonly PeriodPreset[];
  /** The first date with data, the earliest day the calendar offers; null while unknown. */
  first: string | null;
  today: string;
  onPeriodChange: (period: Period) => void;
  className?: string;
}

function PeriodPicker({
  period,
  range,
  presets,
  first,
  today,
  onPeriodChange,
  className,
}: PeriodPickerProps) {
  const locale = useSelector(localeAtom);
  const phone = !useMediaQuery("(min-width: 640px)");
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  // Opening puts focus on the chosen preset, or on Custom, so the arrows start there.
  const chosen = useRef<HTMLButtonElement>(null);
  const label = periodLabel(period, range, today, locale);

  const pick = (next: Period) => {
    onPeriodChange(next);
    setOpen(false);
  };
  const face = (
    <>
      <CalendarBlankIcon data-icon="inline-start" className="text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-left">{label}</span>
      <CaretDownIcon data-icon="inline-end" className="text-muted-foreground" />
    </>
  );
  const body = (
    <PeriodPanel
      period={period}
      range={range}
      presets={presets}
      first={first}
      today={today}
      phone={phone}
      chosenRef={chosen}
      onPick={pick}
    />
  );
  const buttonProps = {
    ref: trigger,
    variant: "outline",
    "aria-label": m.period_picker_open({ period: label }),
    className: cn("justify-start sm:min-w-68", className),
  } as const;

  if (phone)
    return (
      <>
        <Button
          {...buttonProps}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
        >
          {face}
        </Button>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="bottom"
            initialFocus={chosen}
            finalFocus={trigger}
            className="max-h-[90dvh] overflow-y-auto rounded-t-2xl pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <SheetHeader className="pb-2">
              <SheetTitle>{m.period_picker_label()}</SheetTitle>
            </SheetHeader>
            {body}
          </SheetContent>
        </Sheet>
      </>
    );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={<Button {...buttonProps} />}>{face}</PopoverTrigger>
      <PopoverContent
        align="end"
        initialFocus={chosen}
        aria-label={m.period_picker_label()}
        className="w-auto p-0"
      >
        {body}
      </PopoverContent>
    </Popover>
  );
}

function PeriodPanel({
  period,
  range,
  presets,
  first,
  today,
  phone,
  chosenRef,
  onPick,
}: Omit<PeriodPickerProps, "onPeriodChange" | "className"> & {
  phone: boolean;
  chosenRef: React.Ref<HTMLButtonElement>;
  onPick: (period: Period) => void;
}) {
  const locale = useSelector(localeAtom);
  const wide = useMediaQuery("(min-width: 1024px)");
  const calendar = useRef<HTMLDivElement>(null);
  // The first day pressed, waiting for the last; the shown period stays until both are picked.
  const [start, setStart] = useState<string | null>(null);
  const days = rangeDays(range);
  const months = wide ? 2 : 1;
  const value = isPreset(period) ? period : CUSTOM;
  const lastMonth = dateOf(today);
  // The months that open: the ones ending with the period's last day.
  const shown = dateOf(days.last);
  const opening = new Date(shown.getFullYear(), shown.getMonth() - (months - 1), 1, 12);

  // Custom moves focus to the calendar's day in the tab order, where the arrows pick days.
  const toCalendar = () =>
    calendar.current?.querySelector<HTMLButtonElement>('button[data-day][tabindex="0"]')?.focus();

  // The list stands in a column on wide screens: up and down move through it, as left and right do.
  const onListKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (phone || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[index + (event.key === "ArrowDown" ? 1 : -1)];
    if (index === -1 || !next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <div className={cn("flex", phone ? "flex-col gap-2" : "flex-row")}>
      <ToggleGroup
        aria-label={m.period_presets()}
        spacing={phone ? 2 : 1}
        value={[value]}
        onValueChange={(next) => {
          const picked = presets.find((p) => next.includes(p));
          if (picked !== undefined) onPick(picked);
          // Custom, or the chosen item pressed again: a preset applies again, Custom goes to days
          else if (isPreset(period) && !next.includes(CUSTOM)) onPick(period);
          else toCalendar();
        }}
        onKeyDown={onListKeyDown}
        className={cn(
          phone
            ? "grid w-full grid-cols-2 px-4 *:justify-start"
            : "min-w-44 flex-col items-stretch self-start p-2 *:justify-start",
        )}
      >
        {presets.map((preset) => (
          <ToggleGroupItem
            key={preset}
            value={preset}
            ref={preset === value ? chosenRef : undefined}
          >
            {presetLabel(preset, today)}
          </ToggleGroupItem>
        ))}
        <ToggleGroupItem value={CUSTOM} ref={value === CUSTOM ? chosenRef : undefined}>
          {m.period_custom()}
        </ToggleGroupItem>
      </ToggleGroup>
      <Separator orientation={phone ? "horizontal" : "vertical"} />
      <div ref={calendar} className="flex flex-col items-center pb-3">
        <Calendar
          mode="range"
          numberOfMonths={months}
          // a day of the next month drawn in this one would show the range twice
          showOutsideDays={false}
          defaultMonth={opening}
          startMonth={first === null ? undefined : dateOf(first)}
          endMonth={lastMonth}
          disabled={[...(first === null ? [] : [{ before: dateOf(first) }]), { after: lastMonth }]}
          selected={
            start === null
              ? { from: dateOf(days.first), to: dateOf(days.last) }
              : { from: dateOf(start), to: undefined }
          }
          onSelect={(_, pressed) => {
            const day = isoDate(pressed);
            if (start === null) return setStart(day);
            setStart(null);
            onPick(start <= day ? { first: start, last: day } : { first: day, last: start });
          }}
          {...calendarOptions(locale)}
        />
        <p aria-live="polite" className="px-4 type-label font-normal text-muted-foreground">
          {start === null
            ? m.period_pick_first()
            : m.period_pick_last({ date: formatDate(start, locale) })}
        </p>
      </div>
    </div>
  );
}

export { PeriodPicker };
