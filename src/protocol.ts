export {}

declare module 'orca' {
  interface PluginRequests {
    'stats.get': { output: StatsSnapshot }
    'stats.refresh': { output: StatsSnapshot }
  }
  interface PluginPanelEvents {
    'stats.changed': { snapshot: StatsSnapshot }
  }
}

export type WindowKey = '5h' | 'week' | 'month'

export type ModelRow = {
  provider: string
  model: string
  requests: number
  errors: number
  tokens: number
  costUsd: number
  allowance?: number
}

export type StatsSnapshot = {
  generatedAt: number
  source: 'pi-extension' | 'pi-sessions' | 'combined' | 'none'
  sessionsScanned: number
  messagesScanned: number
  eventsScanned: number
  truncated: boolean
  windows: Record<WindowKey, ModelRow[]>
}
