import { eventToMessage, parseEventLine } from './events-log.ts'

function assert(cond: boolean, msg: string): void {
  if (!cond) throw new Error(msg)
}

const line = JSON.stringify({
  v: 1, source: 'pi-extension', id: 'x1', timestamp: 1760000000000,
  provider: 'litellm', model: 'go/deepseek-v4.1-flash', httpStatus: 200,
  result: 'success', errors: 0,
  usage: { input: 10, output: 5, totalTokens: 15, cost: { total: 0.001 } },
  stopReason: 'stop',
})
const ev = parseEventLine(line)
assert(ev !== null && ev.provider === 'litellm' && ev.httpStatus === 200 && ev.result === 'success', 'event parses')
const m = eventToMessage(ev!)
assert(m.stopReason !== 'error' && m.usage?.totalTokens === 15, 'success maps to non-error message')

const errLine = JSON.stringify({
  v: 1, timestamp: 1760000001000, provider: 'litellm', model: 'go/x',
  httpStatus: 500, result: 'error', errors: 1, usage: null, stopReason: 'error',
})
const ev2 = parseEventLine(errLine)
assert(ev2 !== null && ev2.errors === 1, 'error event parses')
assert(eventToMessage(ev2!).stopReason === 'error', 'error maps to error message')

assert(parseEventLine('garbage') === null, 'garbage tolerated')
assert(parseEventLine(JSON.stringify({ provider: 'p' })) === null, 'missing model rejected')

console.log('events-log.test OK')
