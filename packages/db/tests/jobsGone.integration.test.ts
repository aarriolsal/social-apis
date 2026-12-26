import { expect, test } from 'bun:test'
import { sql } from 'drizzle-orm'
import { storeContent } from '../src/content'
import { addTarget } from '../src/jobs'
import { goneCandidates, markChecked } from '../src/jobsGone'
import { contentSuite } from './contentFixture'

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

contentSuite('deleted posts', (db) => {
  test('a post inside what the profile’s refresh brought, but not in it, is a candidate', async () => {
    // Three posts of a followed profile; the refresh 10 minutes ago only brought the first and the last.
    await storeContent(db(), {
      posts: ['1', '2', '3'].map((id) => ({
        network: 'x',
        externalId: id,
        author: { username: 'NASA' },
        text: `Post ${id}`,
        createdAt: daysAgo(Number(id)),
        path: `/x/status/${id}`,
        url: `https://x.com/NASA/status/${id}`,
      })),
    })
    await addTarget(db(), { network: 'x', kind: 'profile', key: 'NASA', source: 'follow', intervalMinutes: 60 })
    await db().execute(sql`UPDATE crawl_targets SET last_run = now() - interval '10 minutes', last_ok = now() - interval '5 minutes'`)
    await db().execute(sql`UPDATE posts SET first_seen = now() - interval '1 day', last_seen = now() - interval '1 day'`)
    await db().execute(sql`UPDATE posts SET last_seen = now() - interval '6 minutes' WHERE external_id IN ('1', '3')`)

    expect(await goneCandidates(db(), [], 10)).toEqual([])
    expect(await goneCandidates(db(), ['telegram'], 10)).toEqual([])
    const [candidate, ...others] = await goneCandidates(db(), ['x'], 10)
    expect(others).toEqual([])
    expect(candidate).toMatchObject({ network: 'x', externalId: '2' })
  })

  test('not found once is missing; twice, deleted; found again, not missing', async () => {
    const [candidate] = await goneCandidates(db(), ['x'], 10)
    const state = async () =>
      (
        await db().execute<{ missing: boolean; deleted: boolean }>(
          sql`SELECT missing_at IS NOT NULL AS missing, deleted_at IS NOT NULL AS deleted FROM posts WHERE id = ${candidate.id}`,
        )
      )[0]
    await markChecked(db(), candidate.id, false)
    expect(await state()).toEqual({ missing: true, deleted: false })
    // Not asked again within the hour of the first «not found».
    expect(await goneCandidates(db(), ['x'], 10)).toEqual([])
    await markChecked(db(), candidate.id, true)
    expect(await state()).toEqual({ missing: false, deleted: false })
    await markChecked(db(), candidate.id, false)
    await markChecked(db(), candidate.id, false)
    expect(await state()).toEqual({ missing: true, deleted: true })
  })
})
