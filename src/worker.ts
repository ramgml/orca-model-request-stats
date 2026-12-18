// Model Request Stats worker.
//
// Orca has no http.response hook (unlike OpenCode), so exact HTTP status
// per request is not observable from a plugin. Pi persists every assistant
// message with provider/model/usage/stopReason in its session JSONL files,
// which this trusted worker reads (read-only) and aggregates. Error counts
// here mean "assistant message ended in error", not HTTP 4xx/5xx.
//
// The panel asks for a snapshot; the worker scans pi sessions, aggregates
// the 5h/week/month windows, caches the snapshot in plugin storage, and
// posts updates to open panels. agent.listSessions is consulted only as a
// fallback activity hint when no pi sessions are found.
import type { OrcaWorkerApi } from 'orca/worker'
import { aggregate, visibleRows } from './stats.ts'
import { scanSessions } from './sessions.ts'
import type { StatsSnapshot } from './protocol.ts'

const SNAPSHOT_KEY = 'snapshot-v1'
const CACHE_MS = 10_000

function piSessionsRoot(): string {
  const home = process.env.HOME || ''
  return process.env.PI_SESSIONS_DIR || (home ? `${home}/.pi/agent/sessions` : '')
}

let cache: { at: number; snapshot: StatsSnapshot } | null = null
let inflight: Promise<StatsSnapshot> | null = null

async function buildSnapshot(orca: OrcaWorkerApi, force: boolean): Promise<StatsSnapshot> {
  const now = Date.now()
  if (!force && cache && now - cache.at < CACHE_MS) return cache.snapshot
  if (inflight) return inflight

  inflight = (async (): Promise<StatsSnapshot> => {
    const root = piSessionsRoot()
    let messages: ReturnType<typeof scanSessions>['messages'] = []
    let filesScanned = 0
    let truncated = false
    if (root) {
      try {
        const r = scanSessions(root, now)
        messages = r.messages
        filesScanned = r.filesScanned
        truncated = r.truncated
      } catch (e) {
        orca.log(`session scan failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
    if (messages.length === 0 && orca.host.has('agent.listSessions')) {
      try {
        const listed = await orca.host.call('agent.listSessions', { limit: 50 })
        orca.log(`no pi sessions found; agent.listSessions returned ${listed.sessions.length} sessions (fallback hint only)`)
      } catch {
        // listSessions is optional; absence is not an error.
      }
    }
    const windows = visibleRows(aggregate(messages, now))
    const snapshot: StatsSnapshot = {
      generatedAt: now,
      source: messages.length > 0 ? 'pi-sessions' : 'none',
      sessionsScanned: filesScanned,
      messagesScanned: messages.length,
      truncated,
      windows,
    }
    cache = { at: now, snapshot }
    try {
      await orca.storage.set(SNAPSHOT_KEY, snapshot as unknown as never)
    } catch {
      // storage is a cache; failure must not break the panel
    }
    return snapshot
  })()

  try {
    return await inflight
  } finally {
    inflight = null
  }
}

export default function activate(orca: OrcaWorkerApi): void {
  orca.panels.handle('stats.get', async () => buildSnapshot(orca, false))
  orca.panels.handle('stats.refresh', async () => {
    const snapshot = await buildSnapshot(orca, true)
    orca.panels.post('stats.changed', { snapshot })
    return snapshot
  })
}
