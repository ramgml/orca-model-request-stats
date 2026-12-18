// Pure aggregation over extracted pi assistant messages.
// Kept free of fs/orca imports so it can be unit-tested directly.

export type AssistantMessage = {
  timestamp: number
  provider: string
  model: string
  usage?: {
    input?: number
    output?: number
    cacheRead?: number
    cacheWrite?: number
    reasoning?: number
    totalTokens?: number
    cost?: { total?: number }
  }
  stopReason?: string | null
  errorMessage?: string | null
}

export type ModelAgg = {
  provider: string
  model: string
  requests: number
  errors: number
  tokens: number
  costUsd: number
}

export type WindowKey = '5h' | 'week' | 'month'

export const FIVE_HOURS_MS = 5 * 60 * 60 * 1000

export function weekStartUtc(now: number): number {
  const d = new Date(now)
  const day = d.getUTCDay() // 0 Sun .. 6 Sat
  const diff = (day + 6) % 7 // days since Monday
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - diff)
}

export function monthStartUtc(now: number): number {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
}

export function windowStart(key: WindowKey, now: number): number {
  if (key === '5h') return now - FIVE_HOURS_MS
  if (key === 'week') return weekStartUtc(now)
  return monthStartUtc(now)
}

export function isErrorMessage(m: AssistantMessage): boolean {
  return m.stopReason === 'error' || Boolean(m.errorMessage)
}

export function aggregate(
  messages: AssistantMessage[],
  now: number,
): Record<WindowKey, ModelAgg[]> {
  const starts: Record<WindowKey, number> = {
    '5h': windowStart('5h', now),
    week: windowStart('week', now),
    month: windowStart('month', now),
  }
  const out: Record<WindowKey, Map<string, ModelAgg>> = {
    '5h': new Map(),
    week: new Map(),
    month: new Map(),
  }
  for (const m of messages) {
    const key = `${m.provider}\0${m.model}`
    const err = isErrorMessage(m)
    const tokens = m.usage?.totalTokens ?? 0
    const cost = m.usage?.cost?.total ?? 0
    const keys: WindowKey[] = []
    if (m.timestamp >= starts['5h']) keys.push('5h')
    if (m.timestamp >= starts.week) keys.push('week')
    if (m.timestamp >= starts.month) keys.push('month')
    for (const w of keys) {
      const map = out[w]
      let row = map.get(key)
      if (!row) {
        row = { provider: m.provider, model: m.model, requests: 0, errors: 0, tokens: 0, costUsd: 0 }
        map.set(key, row)
      }
      row.requests += 1
      if (err) row.errors += 1
      row.tokens += tokens
      row.costUsd += cost
    }
  }
  const sorted = (map: Map<string, ModelAgg>) =>
    [...map.values()].sort((a, b) => b.requests - a.requests || a.provider.localeCompare(b.provider) || a.model.localeCompare(b.model))
  return { '5h': sorted(out['5h']), week: sorted(out.week), month: sorted(out.month) }
}

/** Models with zero requests in every window are hidden (mirrors the OpenCode plugin). */
export function visibleRows(windows: Record<WindowKey, ModelAgg[]>): Record<WindowKey, ModelAgg[]> {
  const keep = new Set<string>()
  for (const rows of Object.values(windows)) {
    for (const r of rows) if (r.requests > 0) keep.add(`${r.provider}\0${r.model}`)
  }
  const filter = (rows: ModelAgg[]) => rows.filter(r => keep.has(`${r.provider}\0${r.model}`))
  return { '5h': filter(windows['5h']), week: filter(windows.week), month: filter(windows.month) }
}
