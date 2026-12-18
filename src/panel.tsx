// No build step: Orca strips types and compiles JSX when the panel loads.
import {
  atom,
  Button,
  Heading,
  plugin,
  read,
  Row,
  set,
  Stack,
  Table,
  Text,
  type PanelContext,
  type TableColumn,
  type TableRow,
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

const COLUMNS: TableColumn[] = [
  { key: 'model', label: 'Model', align: 'start' },
  { key: 'requests', label: 'Req', align: 'end', width: 'xs' },
  { key: 'errors', label: 'Err', align: 'end', width: 'xs' },
  { key: 'tokens', label: 'Tokens', align: 'end', width: 'sm', hideBelow: 'sm' },
  { key: 'cost', label: 'Cost', align: 'end', width: 'sm', hideBelow: 'md' },
]

function toRows(rows: ModelRow[]): TableRow[] {
  return rows.map((r) => ({
    key: `${r.provider}/${r.model}`,
    cells: {
      model: `${r.provider} · ${r.model}`,
      requests: r.requests,
      errors: r.errors > 0 ? r.errors : '—',
      tokens: fmtTokens(r.tokens),
      cost: fmtCost(r.costUsd),
    },
  }))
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
  const rows = toRows(snap?.windows[w] ?? [])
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
      ) : (
        <Table
          label="Model requests"
          columns={COLUMNS}
          rows={rows}
          selectionMode="none"
          emptyText="no requests recorded yet"
        />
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
