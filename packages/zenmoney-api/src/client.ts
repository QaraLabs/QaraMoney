// Browser/Node client for POST /v8/diff/. API: https://github.com/zenmoney/ZenPlugins/wiki/ZenMoney-API
import type { DiffPayload, DiffRequest, DiffResponse, EntityName, UnixSeconds } from './types.ts'

export const ZENMONEY_BASE_URL = 'https://api.zenmoney.ru'

export interface DiffClientOptions {
  token: string
  baseUrl?: string
  fetch?: typeof fetch
  /** Per request, including a full sync. */
  timeoutMs?: number
  /** Extra attempts on network errors, timeouts, 429 and 5xx. */
  retries?: number
  /** Max JSON bytes per pushed chunk. */
  chunkBytes?: number
  /** Injected in tests. */
  sleep?: (ms: number) => Promise<void>
}

export interface DiffClient {
  /** Pull (no entity arrays) or push. Large pushes are split; the merged response ends with the last chunk's cursor. */
  diff(request: DiffRequest): Promise<DiffResponse>
}

export class ZenMoneyError extends Error {
  readonly status: number
  readonly body: unknown
  constructor(status: number, body: unknown) {
    const message = (body as { error?: { message?: string } } | null)?.error?.message
    super(`ZenMoney diff failed: HTTP ${status}${message ? `: ${message}` : ''}`)
    this.status = status
    this.body = body
  }
}

/** A split push failed after some chunks were accepted: `response` merges their answers, `unsent` holds the rest. */
export class PartialPushError extends Error {
  readonly response: DiffResponse
  readonly unsent: DiffPayload
  constructor(response: DiffResponse, unsent: DiffPayload, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
    this.response = response
    this.unsent = unsent
  }
}

const mergeChunks = (chunks: DiffRequest[]): DiffPayload => {
  const merged: Record<string, unknown[]> = {}
  for (const { currentClientTimestamp, serverTimestamp, forceFetch, ...rows } of chunks) for (const [key, list] of Object.entries(rows)) (merged[key] ??= []).push(...(list as unknown[]))
  return merged as DiffPayload
}

const sleepMs =(ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
const BACKOFF_MS = [1000, 3000, 10000]

export function createDiffClient(options: DiffClientOptions): DiffClient {
  const {
    token,
    baseUrl = ZENMONEY_BASE_URL,
    fetch: fetchFn = globalThis.fetch.bind(globalThis),
    timeoutMs = 60_000,
    retries = 2,
    chunkBytes = 900_000,
    sleep = sleepMs,
  } = options
  const url = `${baseUrl.replace(/\/$/, '')}/v8/diff/`

  async function send(body: DiffRequest): Promise<DiffResponse> {
    for (let attempt = 0; ; attempt++) {
      let res: Response
      try {
        res = await fetchFn(url, {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        })
      } catch (error) {
        if (attempt >= retries) throw error
        await sleep(BACKOFF_MS[attempt] ?? 10000)
        continue
      }
      if (res.ok) return (await res.json()) as DiffResponse
      const retryable = res.status === 429 || res.status >= 500
      if (!retryable || attempt >= retries) throw new ZenMoneyError(res.status, await res.json().catch(() => null))
      const retryAfter = Number(res.headers.get('Retry-After'))
      await sleep(retryAfter > 0 ? Math.min(retryAfter, 120) * 1000 : (BACKOFF_MS[attempt] ?? 10000))
    }
  }

  return {
    async diff(request) {
      const chunks = splitRequest(request, chunkBytes)
      if (chunks.length === 1) return send(request)
      const merged: Record<string, unknown[]> = {}
      let serverTimestamp = request.serverTimestamp
      // Every chunk reads from the original cursor, so the last response already covers the earlier ones;
      // concatenating is still safe because applying a diff is idempotent and later rows win.
      for (const [i, chunk] of chunks.entries()) {
        let res: DiffResponse
        try {
          res = await send(chunk)
        } catch (error) {
          if (i === 0) throw error
          throw new PartialPushError({ ...merged, serverTimestamp } as DiffResponse, mergeChunks(chunks.slice(i)), error)
        }
        serverTimestamp = res.serverTimestamp
        for (const [key, rows] of Object.entries(res)) if (Array.isArray(rows)) (merged[key] ??= []).push(...rows)
      }
      return { ...merged, serverTimestamp } as DiffResponse
    },
  }
}

const byteLength = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length

const DEPENDENCY_ORDER = ['instrument', 'company', 'user', 'account', 'tag', 'merchant', 'reminder', 'reminderMarker', 'transaction', 'budget']

/** Packs entity rows into requests of at most `maxBytes`; deletions go last so new rows land before tombstones. */
export function splitRequest(request: DiffRequest, maxBytes: number): DiffRequest[] {
  const { currentClientTimestamp, serverTimestamp, forceFetch, deletion, ...entities } = request
  const base: DiffRequest = forceFetch ? { currentClientTimestamp, serverTimestamp, forceFetch } : { currentClientTimestamp, serverTimestamp }
  // referenced objects first, so a chunk never points at a row that only a later chunk creates
  const rank = (key: string) => (DEPENDENCY_ORDER.indexOf(key) + 1 || DEPENDENCY_ORDER.length + 1)
  const items: [string, unknown][] = [
    ...Object.entries(entities).sort(([a], [b]) => rank(a) - rank(b)).flatMap(([key, rows]) => (rows as unknown[]).map(row => [key, row] as [string, unknown])),
    ...(deletion ?? []).map(row => ['deletion', row] as [string, unknown]),
  ]
  if (items.length === 0 || byteLength(request) <= maxBytes) return [request]

  const chunks: DiffRequest[] = []
  let chunk: Record<string, unknown[]> = {}
  let size = byteLength(base)
  for (const [key, row] of items) {
    const rowSize = byteLength(row) + key.length + 4
    if (size + rowSize > maxBytes && Object.keys(chunk).length > 0) {
      chunks.push({ ...base, ...chunk } as DiffRequest)
      chunk = {}
      size = byteLength(base)
    }
    ;(chunk[key] ??= []).push(row)
    size += rowSize
  }
  chunks.push({ ...base, ...chunk } as DiffRequest)
  return chunks
}

export interface PushProblem {
  object: string
  id: string
  reason: 'missing' | 'mismatch'
  field?: string
}

/** Identity of a row: `id`, or `tag#date` for budgets (they have no id). */
export function entityKey(object: string, row: Record<string, unknown>): string {
  return object === 'budget' ? `${row.tag ?? 'null'}#${row.date}` : String(row.id)
}

/**
 * HTTP 200 does not mean the server kept a pushed row (stale `changed`, reused deleted id, ...).
 * Re-pulls from `since` (cursor before the push; 0 = full sync) and checks that every pushed row is there
 * with the fields we sent (except `changed`, the server stamps its own) and every deletion came back.
 */
export async function verifyPush(client: DiffClient, pushed: DiffPayload, since: UnixSeconds = 0): Promise<PushProblem[]> {
  const pulled = await client.diff({ currentClientTimestamp: Math.floor(Date.now() / 1000), serverTimestamp: Math.max(0, since - 1) })
  const problems: PushProblem[] = []
  for (const [object, rows] of Object.entries(pushed) as unknown as [EntityName | 'deletion', Record<string, unknown>[]][]) {
    if (object === 'deletion') {
      const gone = new Set((pulled.deletion ?? []).map(d => `${d.object}:${d.id}`))
      for (const d of rows) if (!gone.has(`${d.object}:${d.id}`)) problems.push({ object: String(d.object), id: String(d.id), reason: 'missing' })
      continue
    }
    const found = new Map(((pulled[object] ?? []) as unknown as Record<string, unknown>[]).map(r => [entityKey(object, r), r]))
    for (const row of rows) {
      const id = entityKey(object, row)
      const got = found.get(id)
      if (!got) {
        problems.push({ object, id, reason: 'missing' })
        continue
      }
      for (const [field, value] of Object.entries(row)) {
        if (field !== 'changed' && JSON.stringify(got[field] ?? null) !== JSON.stringify(value ?? null)) {
          problems.push({ object, id, reason: 'mismatch', field })
          break
        }
      }
    }
  }
  return problems
}
