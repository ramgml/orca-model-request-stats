// Reads pi session JSONL files (assistant messages only) from the pi
// sessions directory. Defensive by design: partial last lines, replaced
// files and unexpected shapes are tolerated; prompts/tool content are
// never retained.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { AssistantMessage } from './stats.ts'

export const MAX_FILES = 400
export const MAX_BYTES_PER_FILE = 32 * 1024 * 1024
export const MAX_AGE_MS = 45 * 24 * 60 * 60 * 1000

export type ScanResult = {
  messages: AssistantMessage[]
  filesScanned: number
  truncated: boolean
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

export function parseSessionLine(line: string): AssistantMessage | null {
  let e: unknown
  try {
    e = JSON.parse(line)
  } catch {
    return null
  }
  if (!isRecord(e) || e.type !== 'message' || !isRecord(e.message)) return null
  const m = e.message
  if (m.role !== 'assistant') return null
  const provider = typeof m.provider === 'string' ? m.provider : ''
  const model = typeof m.model === 'string' ? m.model : ''
  if (!provider || !model) return null
  const tsRaw = typeof e.timestamp === 'number' ? e.timestamp : typeof e.timestamp === 'string' ? Date.parse(e.timestamp) : typeof m.timestamp === 'number' ? m.timestamp : typeof m.timestamp === 'string' ? Date.parse(m.timestamp) : 0
  const ts = Number.isFinite(tsRaw) ? tsRaw : 0
  const usage = isRecord(m.usage) ? m.usage : undefined
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
  const cost = usage && isRecord(usage.cost) ? { total: num(usage.cost.total) } : undefined
  return {
    timestamp: ts,
    provider,
    model,
    usage: usage
      ? {
          input: num(usage.input),
          output: num(usage.output),
          cacheRead: num(usage.cacheRead),
          cacheWrite: num(usage.cacheWrite),
          reasoning: num(usage.reasoning),
          totalTokens: num(usage.totalTokens),
          cost,
        }
      : undefined,
    stopReason: typeof m.stopReason === 'string' ? m.stopReason : null,
    errorMessage: typeof m.errorMessage === 'string' ? m.errorMessage : null,
  }
}

export function listSessionFiles(root: string, now: number): string[] {
  const out: string[] = []
  let truncated = false
  let dirs: string[] = []
  try {
    dirs = readdirSync(root)
  } catch {
    return out
  }
  for (const d of dirs) {
    let files: string[] = []
    try {
      files = readdirSync(join(root, d))
    } catch {
      continue
    }
    for (const f of files) {
      if (!f.endsWith('.jsonl')) continue
      const p = join(root, d, f)
      try {
        const st = statSync(p)
        if (now - st.mtimeMs > MAX_AGE_MS) continue
        out.push(p)
      } catch {
        continue
      }
    }
  }
  out.sort()
  if (out.length > MAX_FILES) {
    truncated = true
    out.length = MAX_FILES
  }
  return truncated ? out : out
}

export function scanSessions(root: string, now: number): ScanResult {
  const files = listSessionFiles(root, now)
  const truncated = files.length >= MAX_FILES
  const messages: AssistantMessage[] = []
  let scanned = 0
  for (const p of files) {
    let raw: string
    try {
      const st = statSync(p)
      if (st.size > MAX_BYTES_PER_FILE) continue
      raw = readFileSync(p, 'utf8')
    } catch {
      continue
    }
    scanned += 1
    for (const line of raw.split('\n')) {
      if (!line.trim()) continue
      const m = parseSessionLine(line)
      if (m) messages.push(m)
    }
  }
  return { messages, filesScanned: scanned, truncated }
}
