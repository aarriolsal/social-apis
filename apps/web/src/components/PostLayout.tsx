import type { ReactNode } from 'react'

// A post's page, the same in every network (as Instagram shows a post): the post on the left,
// its comments on the right in a column of limited height with its own scroll (with whatever
// order or filters they have on top), and below both, more posts of the same account, so
// scrolling the page goes on to them.
export const PostLayout = ({
  post,
  comments,
  commentsTitle = 'Comentarios',
  more,
  moreTitle,
}: {
  post: ReactNode
  comments: ReactNode
  commentsTitle?: string
  more?: ReactNode
  moreTitle?: string
}) => (
  <div className="post-layout">
    <div className="post-layout-main">{post}</div>
    <aside className="post-layout-comments" aria-label={commentsTitle}>
      <h2 className="post-layout-comments-title">{commentsTitle}</h2>
      {/* LoadMore watches this box, not the page, for the next comments. */}
      <div className="post-layout-scroll" data-scroll-root>
        {comments}
      </div>
    </aside>
    {more && (
      <section className="post-layout-more">
        {moreTitle && <h2 className="section-title">{moreTitle}</h2>}
        {more}
      </section>
    )}
  </div>
)
