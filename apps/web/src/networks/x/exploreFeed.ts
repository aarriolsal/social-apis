import type { XHome } from '@social-apis/x/api-types'
import { useConnected } from '../../lib/accounts'
import type { FeedEntry } from '../../lib/feed'
import { source, type Source } from '../../lib/sources'
import { xApi } from './api'
import { xEntry } from './feed'
import { t } from '../../lib/i18n'

const page = (cursor?: string | null) =>
  source(xApi.home('for-you', cursor), (data: XHome) => data.posts.map((post) => xEntry(post)), {
    next: (data) => (data.next_cursor ? xApi.home('for-you', data.next_cursor) : null),
  })

// X's «Para ti» of the connected account, for the home page's «Explorar»: logged out X has
// no home to read.
export const useXExplore = (): Source<FeedEntry[]> => {
  const connected = useConnected('x')
  if (connected == null) return null
  return connected ? page() : { unavailable: t('x.connectForYou') }
}
