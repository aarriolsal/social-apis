import { Link } from 'react-router'
import type { InstagramPopular, InstagramSearchUsers } from '@social-apis/instagram/api-types'
import { MediaGrid } from '../../components/MediaGrid'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { instagramApi, useApi } from '../../lib/api'
import { popularSlug } from '../../lib/format'
import { toGridItem } from './shared'

const PREVIEW_REELS = 6

const toProfile = (username: string) => `/instagram/@${username}`

// Instagram's part of the all-networks results page: the keyword's popular reels as a
// preview, and also the profiles in the Instagram tab (`full`).
export const InstagramSearchSection = ({ query, full = false }: { query: string; full?: boolean }) => {
  const slug = popularSlug(query)
  const popular = useApi<InstagramPopular>(slug ? instagramApi.popular(slug) : null)
  // Instagram finds profiles through Threads, which already shows them in the preview: there
  // they only appear when the word has no popular reels, so the card isn't left empty.
  const noReels = !slug || popular.status === 'error'
  const profiles = useApi<InstagramSearchUsers>(full || noReels ? instagramApi.searchUsers(query) : null)

  const profilesBlock = (
    <>
      <h3 className="subsection-title">Perfiles</h3>
      <Async state={profiles} rows={1}>
        {(data) => <ProfileList profiles={data.profiles} pathFor={toProfile} />}
      </Async>
    </>
  )

  const reelsBlock = (
    <>
      <h3 className="subsection-title">Reels populares</h3>
      <Async
        state={popular}
        rows={1}
        notFound={<p className="empty">Instagram no tiene una página de populares para «{query}».</p>}
      >
        {(data) => (
          <>
            <MediaGrid
              items={(full ? data.reels : data.reels.slice(0, PREVIEW_REELS)).map(toGridItem)}
              empty="Sin reels para este tema."
            />
            {full && data.related.length > 0 && (
              <>
                <h3 className="subsection-title">Búsquedas relacionadas</h3>
                <ul className="chips">
                  {data.related.map((related) => (
                    <li key={related.keyword}>
                      <Link to={`/search?q=${encodeURIComponent(related.keyword)}&tab=instagram`} className="chip">
                        {related.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </>
        )}
      </Async>
    </>
  )

  return full ? (
    <>
      {reelsBlock}
      {profilesBlock}
      <p className="see-more">
        <Link to={`/instagram/popular/${encodeURIComponent(slug)}`}>Abrir la página del tema en la sección de Instagram →</Link>
      </p>
    </>
  ) : noReels ? (
    profilesBlock
  ) : (
    reelsBlock
  )
}
