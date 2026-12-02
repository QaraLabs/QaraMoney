// Planned operations. Read-only for now. Other clients' service reminders and their markers never appear here.
import { useCallback } from "react";

import type { Collection } from "./replica";
import type { Reminder, ReminderMarker } from "./schema";
import { useCollection } from "./session";

export type { Reminder, ReminderMarker };

const selectReminders = (c: Collection<Reminder>) => c.list;

export function useReminders() {
  return useCollection("reminder", selectReminders);
}

/** Markers dated in [from, to) when given, by date. */
export function useReminderMarkers({ from, to }: { from?: string; to?: string } = {}) {
  const select = useCallback(
    (c: Collection<ReminderMarker>) =>
      c.list
        .filter((m) => (from === undefined || m.date >= from) && (to === undefined || m.date < to))
        .sort((a, b) => a.date.localeCompare(b.date)),
    [from, to],
  );
  return useCollection("reminderMarker", select);
}
