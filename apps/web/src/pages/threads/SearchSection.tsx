import { Link } from 'react-router'
import type { ThreadsSearchPosts, ThreadsSearchProfiles } from '@social-apis/threads/api-types'
import { PostList } from '../../components/PostCard'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { threadsApi, useApi } from '../../lib/api'
import { SearchResults } from './SearchResults'

const PREVIEW = 3

export const ThreadsProfileResults = ({ query, full = false }: { query: string; full?: boolean }) => {
  const profiles = useApi<ThreadsSearchProfiles>(threadsApi.searchUsers(query))
  return (
    <Async state={profiles} rows={1}>
      {(data) => <ProfileList profiles={full ? data.profiles : data.profiles.slice(0, PREVIEW)} />}
    </Async>
  )
}

export const ThreadsPostResults = ({ query, full = false }: { query: string; full?: boolean }) => {
  const threads = useApi<ThreadsSearchPosts>(threadsApi.search(query))
  return (
    <>
      <Async state={threads} rows={2}>
        {(data) =>
          full ? (
            <SearchResults threads={data.threads} empty="Sin resultados." />
          ) : (
            <PostList posts={data.threads.slice(0, PREVIEW)} empty="Sin resultados." />
          )
        }
      </Async>
      {full && (
        <p className="see-more">
          <Link to={`/threads/search?q=${encodeURIComponent(query)}`}>Recientes y filtros en la búsqueda de Threads →</Link>
        </p>
      )}
    </>
  )
}

