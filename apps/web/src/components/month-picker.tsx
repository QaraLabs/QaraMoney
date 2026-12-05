import { CaretDownIcon, CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useRef, useState } from "react";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { ToggleGroup, ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import { dateLocale, formatMonth } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { currentMonth, monthSchema, shiftMonth, type Month } from "#/lib/month.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { useMonthStartDay } from "#/shared/api/zenmoney/user.ts";
import { m } from "#/shared/i18n/messages.js";

// The month a screen shows (DESIGN.md, Month picker): an outlined pill with the previous and next
// month on its ends and the month's name between them. It is one control tall (`h-control`) and as
// wide as the locale's longest month name, so stepping through months never moves the arrows;
// given a wider box (`w-full` on a phone) the name takes the room between them. The name opens a picker to jump straight
// to any month: a year stepper over the twelve months, the current month ringed, the chosen one
// filled, and "This month" at the foot. Every month from `first` on can be picked, with data or
// without: `first` is the month of the oldest transaction, and the step back and the months before
// it are disabled, as nothing is there. The screen owns the month (a URL search param) and the
// `←` `→` shortcuts, which it stops at `first` too.
//
//   <MonthPicker month={month} onMonthChange={(month) => navigate({ search: … })} />

const COLUMNS = 3;

/** The twelve months of `month`'s year, `month` among them. */
const sameYear = (month: Month): Month[] =>
  Array.from({ length: 12 }, (_, index) =>
    monthSchema.parse(`${month.slice(0, 4)}-${String(index + 1).padStart(2, "0")}`),
  );

function MonthPicker({
  month,
  onMonthChange,
  first,
  className,
}: {
  month: Month;
  onMonthChange: (month: Month) => void;
  /** The earliest month to step or jump to; none while unknown. */
  first?: Month | undefined;
  className?: string;
}) {
  const locale = useSelector(localeAtom);
  const caps = useShortcutCaps();
  const [open, setOpen] = useState(false);
  // Opening the picker puts focus on the chosen month, so arrows start from there.
  const chosen = useRef<HTMLButtonElement>(null);

  return (
    <div
      data-slot="month-picker"
      role="group"
      aria-label={m.month_picker_label()}
      className={cn(
        "flex h-control shrink-0 items-center rounded-4xl border border-input p-px",
        className,
      )}
    >
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label={m.ui_previous_month()}
              disabled={first !== undefined && month <= first}
              onClick={() => onMonthChange(shiftMonth(month, -1))}
            />
          }
        >
          <CaretLeftIcon />
        </TooltipTrigger>
        <TooltipContent>
          {m.ui_previous_month()}
          <ShortcutKeys keys={caps(shortcuts.previousMonth)} />
        </TooltipContent>
      </Tooltip>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          render={
            <Button
              variant="ghost"
              size="sm"
              aria-label={m.month_picker_open({ month: formatMonth(month, locale) })}
            />
          }
          className="grow max-sm:px-2"
        >
          {/* Every month of the year sits in the same cell, all but the shown one invisible, so
              the label is as wide as the locale's longest month and the arrows never move. */}
          <span className="grid justify-items-center">
            {sameYear(month).map((other) => (
              <span
                key={other}
                aria-hidden={other !== month || undefined}
                aria-live={other === month ? "polite" : undefined}
                className={cn("[grid-area:1/1]", other !== month && "invisible")}
              >
                {formatMonth(other, locale)}
              </span>
            ))}
          </span>
          <CaretDownIcon data-icon="inline-end" className="text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="center" initialFocus={chosen} className="w-80 gap-3 p-3">
          <MonthGrid
            month={month}
            first={first}
            chosenRef={chosen}
            onPick={(picked) => {
              onMonthChange(picked);
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="quiet"
              size="icon-sm"
              aria-label={m.ui_next_month()}
              onClick={() => onMonthChange(shiftMonth(month, 1))}
            />
          }
        >
          <CaretRightIcon />
        </TooltipTrigger>
        <TooltipContent>
          {m.ui_next_month()}
          <ShortcutKeys keys={caps(shortcuts.nextMonth)} />
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

// The picker's body: the year it browses starts at the chosen month's year. Arrow keys move
// through the grid (left and right by one, up and down by a row), Enter or Space picks.
function MonthGrid({
  month,
  first,
  chosenRef,
  onPick,
}: {
  month: Month;
  first: Month | undefined;
  chosenRef: React.Ref<HTMLButtonElement>;
  onPick: (month: Month) => void;
}) {
  const locale = useSelector(localeAtom);
  const today = currentMonth(useMonthStartDay());
  const [year, setYear] = useState(() => Number(month.slice(0, 4)));
  const months = Array.from({ length: 12 }, (_, index) =>
    monthSchema.parse(`${year}-${String(index + 1).padStart(2, "0")}`),
  );
  const short = new Intl.DateTimeFormat(dateLocale(locale), { month: "short" });
  const name = (value: Month) => {
    const text = short.format(new Date(year, Number(value.slice(5, 7)) - 1, 1, 12));
    return text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);
  };

  // Up and down move a whole row; the group itself moves left and right.
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button")];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = items[index + (event.key === "ArrowDown" ? COLUMNS : -COLUMNS)];
    if (index === -1 || !next) return;
    event.preventDefault();
    next.focus();
  };

  return (
    <>
      <div className="flex items-center justify-between">
        <Button
          variant="quiet"
          size="icon-sm"
          aria-label={m.month_picker_previous_year()}
          disabled={first !== undefined && year <= Number(first.slice(0, 4))}
          onClick={() => setYear((y) => y - 1)}
        >
          <CaretLeftIcon />
        </Button>
        <span className="type-title tabular-nums" aria-live="polite">
          {year}
        </span>
        <Button
          variant="quiet"
          size="icon-sm"
          aria-label={m.month_picker_next_year()}
          onClick={() => setYear((y) => y + 1)}
        >
          <CaretRightIcon />
        </Button>
      </div>
      <ToggleGroup
        aria-label={String(year)}
        spacing={1}
        value={months.includes(month) ? [month] : []}
        onValueChange={(next) => {
          const picked = months.find((value) => next.includes(value));
          // Pressing the chosen month again keeps it and closes the picker.
          onPick(picked ?? month);
        }}
        onKeyDown={onKeyDown}
        className="grid w-full grid-cols-3"
      >
        {months.map((value) => (
          <ToggleGroupItem
            key={value}
            value={value}
            disabled={first !== undefined && value < first}
            ref={value === month ? chosenRef : undefined}
            aria-current={value === today ? "date" : undefined}
            aria-label={formatMonth(value, locale)}
            className="w-full text-foreground aria-[current=date]:ring-1 aria-[current=date]:ring-input aria-[current=date]:ring-inset data-pressed:bg-primary data-pressed:text-primary-foreground data-pressed:hover:bg-primary/90"
          >
            {name(value)}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Button variant="secondary" onClick={() => onPick(today)}>
        {m.month_picker_this_month()}
      </Button>
    </>
  );
}

export { MonthPicker };
