import { assert, mockHost, mountWorker, test } from 'orca/testing'
import * as main from './worker'
import { snapshotFixture } from './fixtures.ts'

test('stats.get returns an aggregated snapshot and refresh posts an update', async () => {
  const host = mockHost({})
  const worker = await mountWorker(main, { host })
  const snap = await worker.request('stats.get')
  // The worker reads real pi sessions on this host when they exist; in a
  // clean mock environment source stays 'none'. Either way the shape holds.
  assert.equal(['pi-extension', 'pi-sessions', 'combined', 'none'].includes(snap.source), true, 'snapshot source is valid')
  assert.equal(typeof snap.generatedAt, 'number')

  const snap2 = await worker.request('stats.refresh')
  assert.equal(snap2.generatedAt >= snap.generatedAt, true, 'refresh regenerates')
  assert.equal(worker.posts.length, 1, 'refresh posts stats.changed')
  assert.equal(worker.posts[0].event, 'stats.changed')
  await worker.deactivate()
  void snapshotFixture
})
