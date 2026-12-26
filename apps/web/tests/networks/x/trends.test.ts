import { describe, expect, test } from 'bun:test'
import { ApiError } from '../../../src/lib/api'
import { withDom } from '../../dom'

const load = withDom(async () => ({ ...(await import('../../../src/networks/x/trends')), ...(await import('../../../src/lib/i18n')) }))

describe('X’s trends', () => {
  test('what the list of topics says: connect, failed, loading, or where and of what', () => {
    const { topicsNoteOf, t } = load()
    expect(topicsNoteOf({ connected: false, trends: { status: 'idle' } })).toBe(t('x.connectForTopics'))
    expect(topicsNoteOf({ connected: true, trends: { status: 'loading' } })).toBe(t('x.loadingTopics'))
    expect(topicsNoteOf({ connected: true, trends: { status: 'error', error: new ApiError('caído', 503) } })).toBe(
      t('comments.failed', { error: 'caído' }),
    )
    const success = { status: 'success' as const, data: { topics: [] } as never }
    expect(topicsNoteOf({ connected: true, trends: success })).toBe(t('x.trendingNow', { where: t('x.worldwide'), category: '' }))
    expect(topicsNoteOf({ connected: true, trends: success, placeName: 'España', categoryName: 'Deportes' })).toBe(
      t('x.trendingNow', { where: t('x.inPlace', { place: 'España' }), category: t('x.inCategory', { category: 'Deportes' }) }),
    )
  })

  test('what was chosen, as sources: nothing chosen is none; a topic goes without the categories', () => {
    const { xTrendSources } = load()
    expect(xTrendSources({}, '24h' as never)).toBeNull()
    expect(xTrendSources({ place: ['es'] }, '24h' as never)).toHaveLength(1)
    expect(xTrendSources({ category: ['a', 'b'] }, '24h' as never)).toHaveLength(2)
    expect(xTrendSources({ category: ['a'], topic: ['luna'] }, '24h' as never)).toHaveLength(1)
  })
})
