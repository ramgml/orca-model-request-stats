// Reads the pi-extension event log (~/.pi/agent/model-request-stats/events.jsonl).
// These are exact provider attempts: HTTP status is known, retries count
// separately. Session-file messages are used only as a backfill for
// attempts the extension did not observe (older history), deduplicated by
// timestamp+provider+model proximity handled by the caller merge.
import { readFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { AssistantMessage } from './stats.ts'

export const MAX_EVENTS_BYTES = 64 * 1024 * 1024

export type ExtensionEvent = {
  timestamp: number
  provider: string
  model: string
  httpStatus: number | null
  result: 'success' | 'error' | 'unknown'
  errors: number
  usage?: AssistantMessage['usage']
  stopReason?: string | null
  id?: string
}

export function eventsLogPath(): string {
  const dir = process.env.PI_MODEL_STATS_DIR || join(homedir(), '.pi/agent/model-request-stats')
  return join(dir, 'events.jsonl')
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function parseEventLine(line: string): ExtensionEvent | null {
  let e: unknown
  try {
    e = JSON.parse(line)
  } catch {
    return null
  }
  if (!isRecord(e)) return null
  const provider = typeof e.provider === 'string' ? e.provider : ''
  const model = typeof e.model === 'string' ? e.model : ''
  if (!provider || !model) return null
  const ts = typeof e.timestamp === 'number' ? e.timestamp : 0
  const usage = isRecord(e.usage) ? (e.usage as AssistantMessage['usage']) : undefined
  return {
    timestamp: ts,
    provider,
    model,
    httpStatus: typeof e.httpStatus === 'number' ? e.httpStatus : null,
    result: e.result === 'success' || e.result === 'error' ? e.result : 'unknown',
    errors: typeof e.errors === 'number' ? e.errors : e.result === 'error' ? 1 : 0,
    usage,
    stopReason: typeof e.stopReason === 'string' ? e.stopReason : null,
    id: typeof e.id === 'string' ? e.id : undefined,
  }
}

export function scanEventsLog(path: string): ExtensionEvent[] {
  let raw: string
  try {
    const st = statSync(path)
    if (st.size > MAX_EVENTS_BYTES) return []
    raw = readFileSync(path, 'utf8')
  } catch {
    return []
  }
  const out: ExtensionEvent[] = []
  for (const line of raw.split('\n')) {
    if (!line.trim()) continue
    const ev = parseEventLine(line)
    if (ev) out.push(ev)
  }
  return out
}

/** Convert an exact extension event into the aggregation message shape. */
export function eventToMessage(ev: ExtensionEvent): AssistantMessage {
  return {
    timestamp: ev.timestamp,
    provider: ev.provider,
    model: ev.model,
    usage: ev.usage,
    stopReason: ev.result === 'error' ? 'error' : ev.stopReason ?? 'stop',
    errorMessage: ev.result === 'error' ? `http ${ev.httpStatus ?? '?'}` : null,
  }
}
