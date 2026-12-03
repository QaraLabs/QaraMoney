import { CalendarBlankIcon } from "@phosphor-icons/react";
import { useSelector } from "@tanstack/react-store";
import { useState } from "react";

import { Button } from "#/components/ui/button.tsx";
import { Calendar } from "#/components/ui/calendar.tsx";
import { Popover, PopoverContent, PopoverTrigger } from "#/components/ui/popover.tsx";
import { calendarOptions } from "#/lib/calendar-options.ts";
import { formatDate } from "#/lib/format-date.ts";
import { localeAtom } from "#/lib/locale.ts";
import { isoDate } from "#/lib/month.ts";

// A date field (shadcn's date picker composition): an outlined button with the date written out,
// opening a calendar in the reader's language with the week starting on Monday. Picking a day
// closes it. `variant="filled"` is the field on the raised fill, in a stack of rows without labels
// over them; children follow the date at the field's end, muted (the transaction editor's time).
//
//   <DatePicker id="date" value={date} onValueChange={setDate} />

function DatePicker({
  id,
  value,
  onValueChange,
  variant = "outline",
  children,
}: {
  id?: string;
  value: Date;
  onValueChange: (date: Date) => void;
  variant?: "outline" | "filled";
  children?: React.ReactNode;
}) {
  const locale = useSelector(localeAtom);
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            variant={variant === "filled" ? "secondary" : "outline"}
            className="w-full justify-start font-normal"
          />
        }
      >
        <CalendarBlankIcon data-icon="inline-start" className="text-muted-foreground" />
        {formatDate(isoDate(value), locale)}
        {children && <span className="ml-auto text-muted-foreground tabular-nums">{children}</span>}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          required
          selected={value}
          defaultMonth={value}
          onSelect={(date) => {
            onValueChange(date);
            setOpen(false);
          }}
          {...calendarOptions(locale)}
        />
      </PopoverContent>
    </Popover>
  );
}

export { DatePicker };
