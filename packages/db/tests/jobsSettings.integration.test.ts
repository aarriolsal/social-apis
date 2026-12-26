import { expect, test } from 'bun:test'
import { readSettings, saveSettings } from '../src/jobsSettings'
import { contentSuite } from './contentFixture'

contentSuite('jobs settings', (db) => {
  test('each one saved keeps its last value; none saved is an empty object', async () => {
    expect(await readSettings(db())).toEqual({})
    await saveSettings(db(), { paused: true, followMinutes: 90 })
    await saveSettings(db(), { followMinutes: 60 })
    expect(await readSettings(db())).toEqual({ paused: true, followMinutes: 60 })
  })
})
