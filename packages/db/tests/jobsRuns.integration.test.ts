import { expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { addSchedule, removeTargetById } from '../src/jobs'
import { collectionStats, listRuns, pruneRuns, recordRun } from '../src/jobsRuns'
import { contentSuite } from './contentFixture'

contentSuite('jobs runs', (db) => {
  test('each run is kept with its job’s name, newest first, and stays when the job goes', async () => {
    const trends = await addSchedule(db(), {
      network: 'x',
      kind: 'trending',
      key: 'place=ES&lang=es&period=day',
      name: 'España',
      params: { place: 'ES', lang: 'es', period: 'day' },
      intervalMinutes: 180,
    })
    await recordRun(db(), { target: trends, startedAt: new Date(Date.now() - 1500), ok: true, posts: 25 })
    await recordRun(db(), { target: trends, startedAt: new Date(), ok: false, posts: 0, error: 'HTTP 503' })
    expect((await listRuns(db(), { target: trends.id })).runs.map((run) => [run.ok, run.posts, run.name])).toEqual([
      [false, 0, 'España'],
      [true, 25, 'España'],
    ])
    expect((await listRuns(db(), { failed: true })).total).toBe(1)
    expect((await listRuns(db(), { network: 'telegram' })).total).toBe(0)

    const today = await collectionStats(db())
    expect(today.today).toEqual({ runs: 2, failed: 1, posts: 25 })
    expect(today.days).toHaveLength(14)
    expect(today.next.map((target) => target.id)).toEqual([trends.id])

    await removeTargetById(db(), trends.id)
    expect((await listRuns(db(), {})).runs[0].target_id).toBeNull()
  })

  test('pruning drops only the runs older than the days kept', async () => {
    await db().execute(sql`UPDATE crawl_runs SET started_at = now() - interval '40 days' WHERE ok`)
    expect(await pruneRuns(db(), 30)).toBe(1)
    expect((await listRuns(db(), {})).runs.map((run) => run.ok)).toEqual([false])
  })
})
