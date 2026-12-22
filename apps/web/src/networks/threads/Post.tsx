import { useParams } from 'react-router'
import type {
  ThreadsPost,
  ThreadsPostParents,
  ThreadsPostRelated,
  ThreadsPostReplies,
} from '@social-apis/threads/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { PostChain, PostList } from './PostCard'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { threadsApi } from './api'
import { useRecordVisit } from '../../lib/library'

export const ThreadsPostPage = () => {
  const { code = '' } = useParams()
  const post = useApi<ThreadsPost>(threadsApi.post(code))
  const parents = useApi<ThreadsPostParents>(threadsApi.postParents(code))
  const replies = useApi<ThreadsPostReplies>(threadsApi.postReplies(code))
  const related = useApi<ThreadsPostRelated>(threadsApi.postRelated(code))
  useRecordVisit(
    'threads',
    post.status === 'success'
      ? {
          kind: 'post',
          key: post.data.code,
          label: `@${post.data.author.username}`,
          sublabel: post.data.text ? post.data.text.slice(0, 90) : undefined,
          image: post.data.author.profile_pic_url,
          path: `/threads/post/${post.data.code}`,
        }
      : null,
  )

  return (
    <Async state={post} rows={1}>
      {(data) => (
        <>
          {/* The parents are optional context: show the post on its own until they arrive. */}
          <PostChain
            posts={[...(parents.status === 'success' ? parents.data.parents : []), data]}
            highlightId={data.id}
          />

          <h2 className="section-title">Respuestas</h2>
          <Async state={replies}>{(result) => <PostList posts={result.replies} empty="Sin respuestas." />}</Async>

          <h2 className="section-title">Relacionados</h2>
          <Async state={related} rows={2}>
            {(result) => <PostList posts={result.related} empty="Threads no sugiere hilos relacionados." />}
          </Async>

          <JsonLinks
            paths={[threadsApi.post(code), threadsApi.postParents(code), threadsApi.postReplies(code), threadsApi.postRelated(code)]}
          />
        </>
      )}
    </Async>
  )
}
