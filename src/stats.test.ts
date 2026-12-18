import { aggregate, visibleRows, weekStartUtc, type AssistantMessage } from './stats.ts'

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg)
}
function eq<T>(a: T, b: T, msg: string): void {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg}: ${JSON.stringify(a)} !== ${JSON.stringify(b)}`)
}

// Wed 2026-12-16 12:00 UTC. Week starts Mon 2026-12-14, month starts 2026-12-01.
const NOW = Date.UTC(2026, 11, 16, 12, 0, 0)

function msg(ts: number, over: Partial<AssistantMessage> = {}): AssistantMessage {
  return {
    timestamp: ts,
    provider: 'litellm',
    model: 'go/muse-ember-1.1',
    usage: { totalTokens: 100, cost: { total: 0.01 } },
    stopReason: 'stop',
    ...over,
  }
}

// weekStart
eq(weekStartUtc(NOW), Date.UTC(2026, 11, 14), 'week start Monday')

const messages: AssistantMessage[] = [
  msg(NOW - 1_000), // in all windows
  msg(NOW - 3 * 3600_000, { stopReason: 'error', errorMessage: 'boom' }), // 5h + week + month, error
  msg(NOW - 6 * 3600_000), // week + month, not 5h
  msg(Date.UTC(2026, 11, 13, 12)), // Sunday prev week: month only
  msg(Date.UTC(2026, 10, 30, 12)), // November: none
  msg(NOW - 2_000, { provider: 'minimax', model: 'MiniMax-M4', usage: { totalTokens: 50, cost: { total: 0.005 } } }),
]

const w = aggregate(messages, NOW)
eq(w['5h'].length, 2, '5h has 2 models')
eq(w['5h'][0].requests, 2, '5h top model requests')
eq(w['5h'][0].errors, 1, '5h top model errors')
eq(w['5h'][0].tokens, 200, '5h tokens')
eq(w.week[0].requests, 3, 'week requests')
eq(w.month[0].requests, 4, 'month requests')
assert(w.month[0].requests === 4, 'month includes Sunday')

const v = visibleRows({ '5h': [], week: [], month: w.month })
eq(v.month.length, w.month.length, 'visible keeps models with month requests')
eq(visibleRows({ '5h': [], week: [], month: [] }).month.length, 0, 'empty stays empty')

console.log('stats.test OK')
