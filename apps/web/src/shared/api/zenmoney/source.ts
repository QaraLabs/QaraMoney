// The only seam between the sync engine and where the data comes from: ZenMoney called directly from the browser,
// or the in-memory demo. A future backend would implement the same two calls.
import { createDiffClient, type DiffClientOptions } from "./client";
import { demoDiff } from "./fixture";
import type { DiffPayload, DiffResponse } from "./schema";

export interface DataSource {
  /** Everything changed after `serverTimestamp` (0 = full sync). */
  pull: (serverTimestamp: number) => Promise<DiffResponse>;
  /** Sends whole changed objects; answers like `pull` from the same cursor. */
  push: (changes: DiffPayload, serverTimestamp: number) => Promise<DiffResponse>;
}

const now = () => Math.floor(Date.now() / 1000);

export function zenmoneySource(
  token: string,
  options: Omit<DiffClientOptions, "token"> = {},
): DataSource {
  const client = createDiffClient({ ...options, token });
  return {
    pull: (serverTimestamp) => client.diff({ currentClientTimestamp: now(), serverTimestamp }),
    push: (changes, serverTimestamp) => {
      // the API wants currentClientTimestamp >= every `changed` sent; the engine may stamp past now (see replica save)
      let clock = now();
      for (const [key, rows] of Object.entries(changes)) {
        if (key === "deletion" || !rows) continue;
        for (const row of rows)
          if (typeof row.changed === "number") clock = Math.max(clock, row.changed);
      }
      return client.diff({ ...changes, currentClientTimestamp: clock, serverTimestamp });
    },
  };
}

/** In-memory source for the demo and tests: the full data on the first pull, echoes pushes. Stores nothing. */
export function fixtureSource(data: DiffResponse = demoDiff()): DataSource {
  let serverTimestamp = data.serverTimestamp;
  return {
    pull: async (since) => (since === 0 ? structuredClone(data) : { serverTimestamp }),
    push: async (changes) => ({ ...structuredClone(changes), serverTimestamp: ++serverTimestamp }),
  };
}
