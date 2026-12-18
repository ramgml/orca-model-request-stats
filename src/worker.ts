// Model Request Stats worker.
//
// Two data sources, merged with the exact one taking precedence for its
// time range:
// - pi-extension log (~/.pi/agent/model-request-stats/events.jsonl):
//   exact provider attempts with real HTTP status (from the pi extension's
//   after_provider_response + message_end hooks).
// - pi session files (~/.pi/agent/sessions): historical backfill for
//   attempts before the extension was installed. Session messages that
//   fall inside the extension log's time range for the same
//   provider/model are treated as already counted (inferred), so history
//   is not double-counted.
//
// Error counts from the extension log are real HTTP/provider errors.
// Session-derived errors mean "assistant message ended in error".
import type { OrcaWorkerApi } from 'orca/worker'
import { aggregate, visibleRows, type AssistantMessage } from './stats.ts'
import { scanSessions } from './sessions.ts'
import { eventsLogPath, scanEventsLog, eventToMessage } from './events-log.ts'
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
    // 1) Exact extension events.
    let events: ReturnType<typeof scanEventsLog> = []
    try {
      events = scanEventsLog(eventsLogPath())
    } catch (e) {
      orca.log(`events log scan failed: ${e instanceof Error ? e.message : String(e)}`)
    }
    const exactMessages = events.map(eventToMessage)
    const firstExactTs = events.length ? Math.min(...events.map(e => e.timestamp)) : Infinity

    // 2) Session backfill: only messages before the extension era, so
    //    live attempts are not double-counted.
    const root = piSessionsRoot()
    let sessionMessages: AssistantMessage[] = []
    let filesScanned = 0
    let truncated = false
    if (root) {
      try {
        const r = scanSessions(root, now)
        filesScanned = r.filesScanned
        truncated = r.truncated
        sessionMessages = Number.isFinite(firstExactTs)
          ? r.messages.filter(m => m.timestamp < firstExactTs)
          : r.messages
      } catch (e) {
        orca.log(`session scan failed: ${e instanceof Error ? e.message : String(e)}`)
      }
    }

    if (exactMessages.length === 0 && sessionMessages.length === 0 && orca.host.has('agent.listSessions')) {
      try {
        const listed = await orca.host.call('agent.listSessions', { limit: 50 })
        orca.log(`no pi data found; agent.listSessions returned ${listed.sessions.length} sessions (fallback hint only)`)
      } catch {
        // listSessions is optional; absence is not an error.
      }
    }

    const all = [...exactMessages, ...sessionMessages]
    const windows = visibleRows(aggregate(all, now))
    const source: StatsSnapshot['source'] =
      exactMessages.length > 0 && sessionMessages.length > 0
        ? 'combined'
        : exactMessages.length > 0
          ? 'pi-extension'
          : sessionMessages.length > 0
            ? 'pi-sessions'
            : 'none'
    const snapshot: StatsSnapshot = {
      generatedAt: now,
      source,
      sessionsScanned: filesScanned,
      messagesScanned: sessionMessages.length,
      eventsScanned: exactMessages.length,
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
