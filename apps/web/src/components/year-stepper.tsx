import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { cn } from "cn";

import { Button } from "#/components/ui/button.tsx";
import { m } from "#/shared/i18n/messages.js";

// A year a screen shows, stepped like a month (DESIGN.md, Month picker): one outlined control with
// the previous and next year on its ends and the year between them. The screen owns the year (a
// URL search param) and the `←` `→` shortcuts, and stops them where this stops: at `first`, the
// year of the oldest transaction, and at `last` when the screen has nothing to show after it.
//
//   <YearStepper year={2026} first={2023} last={2026} label="Year" onYearChange={…} />

function YearStepper({
  year,
  onYearChange,
  first,
  last,
  label,
  className,
}: {
  year: number;
  onYearChange: (year: number) => void;
  /** The earliest year to step to; none while unknown. */
  first?: number | undefined;
  /** The latest year to step to; none when any year can be shown. */
  last?: number | undefined;
  /** What the year is, for screen readers: "Year". */
  label: string;
  className?: string;
}) {
  return (
    <div
      data-slot="year-stepper"
      role="group"
      aria-label={label}
      className={cn(
        "flex h-control items-center gap-1 rounded-4xl border border-input p-px max-sm:w-full max-sm:justify-between",
        className,
      )}
    >
      <Button
        variant="quiet"
        size="icon-sm"
        aria-label={m.month_picker_previous_year()}
        disabled={first !== undefined && year <= first}
        onClick={() => onYearChange(year - 1)}
      >
        <CaretLeftIcon />
      </Button>
      <span className="min-w-14 text-center type-control tabular-nums" aria-live="polite">
        {year}
      </span>
      <Button
        variant="quiet"
        size="icon-sm"
        aria-label={m.month_picker_next_year()}
        disabled={last !== undefined && year >= last}
        onClick={() => onYearChange(year + 1)}
      >
        <CaretRightIcon />
      </Button>
    </div>
  );
}

export { YearStepper };
