import { useParams } from 'react-router'
import type { __PASCAL__Post } from '@social-apis/__ID__/api-types'
import { JsonLinks } from '../../components/JsonLinks'
import { FeedPost } from '../../components/library/FeedPost'
import { NotFound } from '../../components/NotFound'
import { Async } from '../../components/States'
import { useApi } from '../../lib/api'
import { __CAMEL__Api } from './api'
import { __CAMEL__Entry } from './feed'

// A post (/__ID__/post/:id).
export const __PASCAL__PostPage = () => {
  const { id = '' } = useParams()
  const answer = useApi<__PASCAL__Post>(__CAMEL__Api.post(id))
  return (
    <div className="profile-page">
      <Async state={answer} notFound={<NotFound />}>
        {(post) => <FeedPost entry={__CAMEL__Entry(post)} aside />}
      </Async>
      <JsonLinks paths={[__CAMEL__Api.post(id)]} />
    </div>
  )
}
