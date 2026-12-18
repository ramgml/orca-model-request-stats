import { defineCheck } from 'orca/testing'
import { snapshotFixture } from './fixtures.ts'

export default defineCheck({
  fresh: {},
  counted: {
    storage: { 'snapshot-v1': snapshotFixture() },
  },
})
