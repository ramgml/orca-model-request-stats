import { parseSessionLine } from './sessions.ts'

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg)
}

const good = JSON.stringify({
  type: 'message',
  timestamp: '2026-12-18T08:27:41.218Z',
  message: {
    role: 'assistant',
    provider: 'litellm',
    model: 'go/muse-ember-1.1',
    stopReason: 'stop',
    usage: { input: 10, output: 5, totalTokens: 15, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0.001 } },
  },
})
const m = parseSessionLine(good)
assert(m !== null, 'good line parses')
assert(m!.provider === 'litellm' && m!.model === 'go/muse-ember-1.1', 'provider/model')
assert(m!.usage?.totalTokens === 15, 'tokens')
assert(m!.usage?.cost?.total === 0.001, 'cost')

assert(parseSessionLine('{"type":"message","mess') === null, 'partial line tolerated')
assert(parseSessionLine(JSON.stringify({ type: 'message', message: { role: 'user', content: 'hi' } })) === null, 'user ignored')
assert(parseSessionLine(JSON.stringify({ type: 'message', message: { role: 'assistant', provider: 'p' } })) === null, 'missing model ignored')
assert(parseSessionLine('not json') === null, 'garbage tolerated')

const err = parseSessionLine(JSON.stringify({
  type: 'message',
  timestamp: 1760000001000,
  message: { role: 'assistant', provider: 'litellm', model: 'go/x', stopReason: 'error', errorMessage: '500' },
}))
assert(err !== null && err.stopReason === 'error' && err.errorMessage === '500', 'error fields kept')

console.log('sessions.test OK')
