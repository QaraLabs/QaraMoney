// Planned operations. Other clients' service reminders and their markers never appear here, and the replica refuses
// to write them.
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";

import type { Collection } from "./replica";
import type { DiffPayload, Reminder, ReminderMarker } from "./schema";
import { useCollection, useReplica } from "./session";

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

/**
 * Saves a planned-operation change as one batch: a reminder with its markers, a marker recorded as a transaction,
 * deletions. One batch, so ZenMoney never sees a marker without its reminder or a recorded marker without its row.
 */
export function useSavePlan() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (
      changes: Pick<DiffPayload, "reminder" | "reminderMarker" | "transaction" | "deletion">,
    ) => replica().save(changes),
  });
}
