import { Link } from 'react-router'
import type { ThreadsSearchPosts, ThreadsSearchProfiles } from '@social-apis/threads/api-types'
import { PostList } from '../../components/PostCard'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { threadsApi, useApi } from '../../lib/api'
import { SearchResults } from './SearchResults'

const PREVIEW = 3

// Threads' part of the all-networks results page: a few profiles and threads, or
// all of them (`full`) in the Threads tab.
export const ThreadsSearchSection = ({ query, full = false }: { query: string; full?: boolean }) => {
  const profiles = useApi<ThreadsSearchProfiles>(threadsApi.searchUsers(query))
  const threads = useApi<ThreadsSearchPosts>(threadsApi.search(query))

  const profilesBlock = (
    <>
      <h3 className="subsection-title">Perfiles</h3>
      <Async state={profiles} rows={1}>
        {(data) => <ProfileList profiles={full ? data.profiles : data.profiles.slice(0, PREVIEW)} />}
      </Async>
    </>
  )

  const threadsBlock = (
    <>
      <h3 className="subsection-title">Hilos</h3>
      <Async state={threads} rows={2}>
        {(data) =>
          full ? (
            <SearchResults threads={data.threads} empty="Sin resultados." />
          ) : (
            <PostList posts={data.threads.slice(0, PREVIEW)} empty="Sin resultados." />
          )
        }
      </Async>
    </>
  )

  // Previews lead with profiles; the full tab with the threads, which matter more there.
  return full ? (
    <>
      {threadsBlock}
      {profilesBlock}
      <p className="see-more">
        <Link to={`/threads/search?q=${encodeURIComponent(query)}`}>Abrir en la sección de Threads →</Link>
      </p>
    </>
  ) : (
    <>
      {profilesBlock}
      {threadsBlock}
    </>
  )
}
