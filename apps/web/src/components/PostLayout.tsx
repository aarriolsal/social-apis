import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react'

// The least either card keeps when the separator moves, and how far an arrow key moves it.
const MIN_PART = 90
const KEY_STEP = 40
// Where the separator was left, for the next upright video.
const STORED = 'social-apis:post-intro-height'

const storedHeight = () => {
  const value = Number(localStorage.getItem(STORED))
  return Number.isFinite(value) && value > 0 ? value : null
}

// The description of an upright video above its comments, each with its own scroll, and between
// them a separator to drag (or move with the keys) to give one more room than the other.
const IntroAndComments = ({ intro, comments }: { intro: ReactNode; comments: ReactNode }) => {
  const box = useRef<HTMLDivElement>(null)
  // Until it's moved: as tall as the description needs, up to half the side.
  const [height, setHeight] = useState<number | null>(storedHeight)

  const clamp = (value: number) => {
    const total = box.current?.clientHeight ?? 0
    return Math.round(Math.min(Math.max(value, MIN_PART), Math.max(MIN_PART, total - MIN_PART)))
  }
  const update = (value: number) => {
    const next = clamp(value)
    setHeight(next)
    localStorage.setItem(STORED, String(next))
  }
  const current = () => box.current?.querySelector<HTMLElement>('.post-layout-intro')?.offsetHeight ?? MIN_PART

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId) || !box.current) return
    update(event.clientY - box.current.getBoundingClientRect().top)
  }
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const moves: Record<string, number> = { ArrowUp: -KEY_STEP, ArrowDown: KEY_STEP, Home: -Infinity, End: Infinity }
    if (!(event.key in moves)) return
    event.preventDefault()
    const by = moves[event.key]
    update(Number.isFinite(by) ? current() + by : by < 0 ? MIN_PART : Infinity)
  }

  return (
    <div
      ref={box}
      className="post-layout-split"
      style={height ? ({ '--intro-height': `${height}px` } as CSSProperties) : undefined}
      data-sized={height ? '' : undefined}
    >
      <section className="post-layout-intro" aria-label="Descripción">
        {intro}
      </section>
      <div
        className="post-layout-divider"
        role="separator"
        aria-orientation="horizontal"
        aria-label="Mover el separador entre la descripción y los comentarios"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onKeyDown={onKeyDown}
        onDoubleClick={() => {
          setHeight(null)
          localStorage.removeItem(STORED)
        }}
        title="Arrastra para repartir el espacio (doble clic: como al principio)"
      />
      {comments}
    </div>
  )
}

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
  intro,
}: {
  post: ReactNode
  comments: ReactNode
  commentsTitle?: string
  more?: ReactNode
  moreTitle?: string
  // A card above the comments (an upright video's description: the video then has the left side
  // to itself, as when it's opened full screen).
  intro?: ReactNode
}) => {
  const panel = (
    <aside className="post-layout-comments" aria-label={commentsTitle}>
      <h2 className="post-layout-comments-title">{commentsTitle}</h2>
      {/* LoadMore watches this box, not the page, for the next comments. */}
      <div className="post-layout-scroll" data-scroll-root>
        {comments}
      </div>
    </aside>
  )
  return (
    <div className="post-layout">
      {/* The comments go down with the post and stop where the account's posts begin. */}
      <div className={intro ? 'post-layout-top with-intro' : 'post-layout-top'}>
        <div className="post-layout-main">{post}</div>
        <div className="post-layout-side">{intro ? <IntroAndComments intro={intro} comments={panel} /> : panel}</div>
      </div>
      {more && (
        <section className="post-layout-more">
          {moreTitle && <h2 className="section-title">{moreTitle}</h2>}
          {more}
        </section>
      )}
    </div>
  )
}
