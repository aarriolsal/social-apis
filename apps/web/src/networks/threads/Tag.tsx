import { useParams } from 'react-router'
import type { ThreadsTag, ThreadsTagProfiles } from '@social-apis/threads/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { ProfileList } from '../../components/ProfileList'
import { Async } from '../../components/States'
import { Tabs } from '../../components/Tabs'
import { useTab, type Tab } from '../../lib/useTab'
import { FollowButton } from '../../components/FollowButton'
import { useApi } from '../../lib/api'
import { threadsApi } from './api'
import { useRecordVisit } from '../../lib/library'
import { SearchResults } from './SearchResults'

type TagTab = 'threads' | 'profiles'

const TABS: Tab<TagTab>[] = [
  { id: 'threads', label: 'Hilos' },
  { id: 'profiles', label: 'Perfiles' },
]

const TagStats = ({ tag }: { tag: ThreadsTag }) => (
  <dl className="stats">
    {tag.total_threads && (
      <div>
        <dt>Hilos en total</dt>
        <dd>{tag.total_threads}</dd>
      </div>
    )}
    {tag.recent_threads && (
      <div>
        <dt>Hilos recientes</dt>
        <dd>{tag.recent_threads}</dd>
      </div>
    )}
    {tag.is_sensitive && (
      <div>
        <dt>Aviso</dt>
        <dd>Tag sensible</dd>
      </div>
    )}
  </dl>
)

export const ThreadsTagPage = () => {
  const { tag = '' } = useParams()
  const [tab, setTab] = useTab(TABS)
  const data = useApi<ThreadsTag>(threadsApi.tag(tag))
  const profiles = useApi<ThreadsTagProfiles>(tab === 'profiles' ? threadsApi.tagProfiles(tag) : null)
  const item = { kind: 'tag' as const, key: tag, label: `#${tag}`, path: `/threads/tag/${encodeURIComponent(tag)}` }
  useRecordVisit(
    'threads',
    data.status === 'success'
      ? { ...item, sublabel: data.data.total_threads ? `${data.data.total_threads} hilos` : undefined }
      : null,
  )

  return (
    <>
      <header className="page-header">
        <p className="muted">Tag</p>
        <h1>#{tag}</h1>
        {data.status === 'success' && <TagStats tag={data.data} />}
        <div className="page-header-actions">
          <FollowButton network="threads" item={item} />
        </div>
      </header>
      <Tabs tabs={TABS} current={tab} onSelect={setTab} />
      {tab === 'threads' ? (
        <Async state={data}>
          {(result) => <SearchResults threads={result.threads} empty="Nadie ha usado este tag todavía." />}
        </Async>
      ) : (
        <Async state={profiles}>{(result) => <ProfileList profiles={result.profiles} />}</Async>
      )}
      <JsonLinks paths={[threadsApi.tag(tag), threadsApi.tagProfiles(tag)]} />
    </>
  )
}
