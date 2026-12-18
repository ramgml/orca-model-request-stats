// No build step: Orca strips types and compiles JSX when the panel loads.
import {
  atom,
  Badge,
  Button,
  Heading,
  plugin,
  read,
  Row,
  set,
  Stack,
  Text,
  type PanelContext,
} from 'orca'
import type { ModelRow, StatsSnapshot, WindowKey } from './protocol.ts'

const snapshot = atom<StatsSnapshot | null>(null)
const win = atom<WindowKey>('stats-window', 'week', { persist: 'plugin' })

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`
  return String(n)
}

function fmtCost(n: number): string {
  return n > 0 ? `$${n.toFixed(4)}` : '—'
}

function groupByProvider(rows: ModelRow[]): [string, ModelRow[]][] {
  const map = new Map<string, ModelRow[]>()
  for (const r of rows) {
    const list = map.get(r.provider) ?? []
    list.push(r)
    map.set(r.provider, list)
  }
  return [...map.entries()]
}

async function refresh(): Promise<void> {
  const answer = await plugin.request('stats.refresh')
  set(snapshot, answer)
}

export function setup(ctx: PanelContext): void {
  ctx.subscriptions.push(
    plugin.on('stats.changed', (payload) => set(snapshot, payload.snapshot)),
  )
  void plugin.request('stats.get').then((answer) => set(snapshot, answer))
}

const WINDOWS: { key: WindowKey; label: string }[] = [
  { key: '5h', label: '5h' },
  { key: 'week', label: 'week' },
  { key: 'month', label: 'month' },
]

export default function Panel() {
  const snap = read(snapshot)
  const w = read(win)
  const rows = snap?.windows[w] ?? []
  const providers = groupByProvider(rows)
  return (
    <Stack gap="sm">
      <Row justify="between">
        <Heading>Model Requests</Heading>
        <Row gap="xs">
          {WINDOWS.map((x) => (
            <Button
              key={x.key}
              variant={w === x.key ? 'primary' : 'ghost'}
              onPress={() => set(win, x.key)}
            >
              {x.label}
            </Button>
          ))}
          <Button variant="ghost" onPress={() => void refresh()}>
            ↻
          </Button>
        </Row>
      </Row>
      {snap === null ? (
        <Text muted>loading…</Text>
      ) : providers.length === 0 ? (
        <Text muted>no requests recorded yet</Text>
      ) : (
        providers.map(([provider, list]) => (
          <Stack key={provider} gap="xs">
            <Text size="xs" muted>
              {provider}
            </Text>
            {list.map((r) => (
              <Row key={`${r.provider}/${r.model}`} justify="between">
                <Text size="xs">{r.model}</Text>
                <Row gap="xs">
                  <Badge tone="accent">{r.requests}</Badge>
                  {r.errors > 0 ? <Badge tone="danger">{r.errors} err</Badge> : null}
                  <Text size="xs" muted>
                    {fmtTokens(r.tokens)} tok
                  </Text>
                  <Text size="xs" muted>
                    {fmtCost(r.costUsd)}
                  </Text>
                </Row>
              </Row>
            ))}
          </Stack>
        ))
      )}
      {snap ? (
        <Text muted size="xs">
          {snap.source === 'none'
            ? 'no pi data found — run pi (with the stats extension) first'
            : `source: ${snap.source} · events: ${snap.eventsScanned} · sessions: ${snap.sessionsScanned}f/${snap.messagesScanned}m${snap.truncated ? ' · truncated' : ''}`}
        </Text>
      ) : null}
      <Text muted size="xs">
        Extension events carry real HTTP status; session backfill errors mean message ended in error.
      </Text>
    </Stack>
  )
}
