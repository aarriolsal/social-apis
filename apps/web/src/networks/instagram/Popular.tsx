import { Link, useParams } from 'react-router'
import type { InstagramPopular } from '@social-apis/instagram/api-types'
import { FollowButton } from '../../components/FollowButton'
import { Icon } from '../../components/Icons'
import { JsonLinks } from '../../components/JsonLinks'
import { EntryGrid } from '../../components/library/EntryGrid'
import { instagramEntry } from './feed'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { instagramApi } from './api'
import { formatCount } from '../../lib/format'
import { popularSlug } from './links'
import { useRecordVisit } from '../../lib/library'
import { NETWORK } from './shared'

const title = (keyword: string) => keyword.replace(/-/g, ' ')

const sourceName = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

// Instagram only has /popular/ pages for some keywords (e.g. "inteligencia-artificial", not "ia").
const NoPopularPage = ({ keyword }: { keyword: string }) => {
  const words = title(keyword)
  return (
    <div className="error-state" role="status">
      <strong>Instagram no tiene una página de populares para «{words}»</strong>
      <span>
        Solo la genera para algunos temas. Prueba con otras palabras (por ejemplo, escrito completo en vez de una abreviatura) o busca «
        {words}» en todas las redes, que también encuentra perfiles.
      </span>
      <ul className="chips">
        <li>
          <Link to={`/search?q=${encodeURIComponent(words)}`} className="chip">
            Buscar «{words}» en todas las redes
          </Link>
        </li>
        <li>
          <Link to="/instagram/popular/inteligencia-artificial" className="chip">
            Ejemplo: inteligencia artificial
          </Link>
        </li>
      </ul>
    </div>
  )
}

export const InstagramPopularPage = () => {
  const { keyword: raw = '' } = useParams()
  const keyword = popularSlug(raw)
  const data = useApi<InstagramPopular>(instagramApi.popular(keyword))
  const item = { kind: 'tag' as const, key: keyword, label: title(keyword), path: `/instagram/popular/${encodeURIComponent(keyword)}` }
  const totalPlays = data.status === 'success' ? data.data.reels.reduce((sum, reel) => sum + (reel.plays ?? 0), 0) : 0
  useRecordVisit(
    NETWORK,
    data.status === 'success' ? { ...item, sublabel: `${data.data.reels.length} reels · ${formatCount(totalPlays)} reproducciones` } : null,
  )

  return (
    <>
      <header className="page-header">
        <p className="muted">Populares en Instagram</p>
        <h1 className="capitalize">{title(keyword)}</h1>
        <div className="page-header-actions profile-actions">
          <FollowButton network={NETWORK} item={item} />
          <a
            href={`https://www.instagram.com/popular/${encodeURIComponent(keyword)}/`}
            target="_blank"
            rel="noreferrer noopener"
            className="text-button"
          >
            <Icon name="external" size={14} /> Ver en Instagram
          </a>
        </div>
      </header>
      <Async state={data} rows={2} notFound={<NoPopularPage keyword={keyword} />}>
        {(result) => (
          <>
            {result.description && (
              <section className="topic-description">
                <p>{result.description.text}</p>
                {result.description.sources.length > 0 && (
                  <p className="muted">
                    Fuentes:{' '}
                    {result.description.sources.map((source, index) => (
                      <span key={source}>
                        {index > 0 && ', '}
                        <a href={source} target="_blank" rel="noreferrer noopener">
                          {sourceName(source)}
                        </a>
                      </span>
                    ))}
                  </p>
                )}
              </section>
            )}
            <h2 className="section-title">
              Reels más vistos{' '}
              <span className="muted">
                · {result.reels.length} reels · {formatCount(totalPlays)} reproducciones
              </span>
            </h2>
            <EntryGrid
              entries={result.reels.map((reel) => instagramEntry(reel))}
              shape="square"
              showAuthor
              empty="No hay reels para este tema."
            />
            {result.incomplete && (
              <p className="hint-inline muted">
                Instagram no ha dado más reels ahora mismo (solo los {result.reels.length} primeros). Vuelve a probar en unos minutos.
              </p>
            )}
            {result.related.length > 0 && (
              <>
                <h2 className="section-title">Búsquedas relacionadas</h2>
                <ul className="chips">
                  {result.related.map((related) => (
                    <li key={related.keyword}>
                      <Link to={`/instagram/popular/${encodeURIComponent(popularSlug(related.keyword))}`} className="chip">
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
      <JsonLinks paths={[instagramApi.popular(keyword)]} />
    </>
  )
}
