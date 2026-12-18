import type { StatsSnapshot } from './protocol.ts'

export function snapshotFixture(overrides: Partial<StatsSnapshot> = {}): StatsSnapshot {
  const now = Date.UTC(2026, 11, 16, 12, 0, 0)
  const row = (provider: string, model: string, requests: number, errors: number) => ({
    provider,
    model,
    requests,
    errors,
    tokens: requests * 100,
    costUsd: requests * 0.01,
  })
  return {
    generatedAt: now,
    source: 'pi-sessions',
    sessionsScanned: 3,
    messagesScanned: 42,
    eventsScanned: 0,
    truncated: false,
    windows: {
      '5h': [row('litellm', 'go/muse-ember-1.1', 12, 1), row('litellm', 'go/deepseek-v4.1-flash', 4, 0)],
      week: [row('litellm', 'go/muse-ember-1.1', 40, 2)],
      month: [row('litellm', 'go/muse-ember-1.1', 120, 5)],
    },
    ...overrides,
  }
}
