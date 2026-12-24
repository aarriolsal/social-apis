import type { ReactNode } from 'react'

// A post's page, the same in every network (as Instagram shows a post): the post on the left,
// its comments on the right, as tall as the post (at least a bit, at most the screen) with their
// own scroll and whatever order or filters they have on top; below both, more posts of the same
// account, so scrolling the page goes on to them.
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
    {/* The comments go down with the post and stop where the account's posts begin. */}
    <div className="post-layout-top">
      <div className="post-layout-main">{post}</div>
      <div className="post-layout-side">
        <aside className="post-layout-comments" aria-label={commentsTitle}>
          <h2 className="post-layout-comments-title">{commentsTitle}</h2>
          {/* LoadMore watches this box, not the page, for the next comments. */}
          <div className="post-layout-scroll" data-scroll-root>
            {comments}
          </div>
        </aside>
      </div>
    </div>
    {more && (
      <section className="post-layout-more">
        {moreTitle && <h2 className="section-title">{moreTitle}</h2>}
        {more}
      </section>
    )}
  </div>
)
