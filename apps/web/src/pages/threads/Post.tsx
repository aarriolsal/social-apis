import { useParams } from 'react-router'
import type {
  ThreadsPost,
  ThreadsPostParents,
  ThreadsPostRelated,
  ThreadsPostReplies,
} from '@social-apis/threads/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { PostChain, PostList } from '../../components/PostCard'
import { Async } from '../../components/States'
import { threadsApi, useApi } from '../../lib/api'

export const ThreadsPostPage = () => {
  const { code = '' } = useParams()
  const post = useApi<ThreadsPost>(threadsApi.post(code))
  const parents = useApi<ThreadsPostParents>(threadsApi.postParents(code))
  const replies = useApi<ThreadsPostReplies>(threadsApi.postReplies(code))
  const related = useApi<ThreadsPostRelated>(threadsApi.postRelated(code))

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
