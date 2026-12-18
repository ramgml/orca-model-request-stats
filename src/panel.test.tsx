import { assert, mockHost, mount, test } from 'orca/testing'
import * as panel from './panel'
import { snapshotFixture } from './fixtures.ts'

test('renders heading and window controls', async () => {
  const host = mockHost({ requests: { 'stats.get': snapshotFixture(), 'stats.refresh': snapshotFixture() } })
  const p = await mount(panel, { host })
  await p.settled()
  const text = JSON.stringify(p.tree())
  assert.equal(text.includes('Model Requests'), true, 'heading shown')
  assert.equal(text.includes('week'), true, 'window control shown')
  await p.unmount()
})
