// The only seam between the app and its data. Today: ZenMoney called directly from the browser, or a fixture.
// A future backend implements the same two calls.
import { createDiffClient, type DiffPayload, type DiffResponse, type UnixSeconds } from '@qaramoney/zenmoney-api'

export interface DataSource {
  /** Everything changed after `serverTimestamp` (0 = full sync). */
  pull(serverTimestamp: UnixSeconds): Promise<DiffResponse>
  /** Sends whole changed objects; answers like `pull` from the same cursor. */
  push(changes: DiffPayload, serverTimestamp: UnixSeconds): Promise<DiffResponse>
}

const now = () => Math.floor(Date.now() / 1000)

export function zenmoneySource(token: string, fetchFn?: typeof fetch): DataSource {
  const client = createDiffClient(fetchFn ? { token, fetch: fetchFn } : { token })
  return {
    pull: serverTimestamp => client.diff({ currentClientTimestamp: now(), serverTimestamp }),
    push: (changes, serverTimestamp) => {
      // the API wants currentClientTimestamp >= every `changed` sent; the store may stamp past now (see store.save)
      const stamps = Object.entries(changes).flatMap(([name, rows]) => (name === 'deletion' ? [] : (rows as { changed: number }[]).map(r => r.changed)))
      return client.diff({ ...changes, currentClientTimestamp: Math.max(now(), ...stamps), serverTimestamp })
    },
  }
}

/** In-memory source for offline development: full data on the first pull, echoes pushes. */
export function fixtureSource(data: DiffResponse): DataSource {
  let serverTimestamp = data.serverTimestamp
  return {
    pull: async since => (since === 0 ? structuredClone(data) : { serverTimestamp }),
    push: async changes => ({ ...structuredClone(changes), serverTimestamp: ++serverTimestamp }),
  }
}
