import { useState } from 'react'
import { t } from '../lib/i18n'
import { playerTime } from '../lib/playerTime'

// The video player's position bar: the time gone, how much is loaded, where a click under the
// mouse would take it, and the length. A live stream has no end: only «en directo».
export const PlayerProgress = ({
  live,
  current,
  duration,
  buffered,
  onSeek,
}: {
  live: boolean
  current: number
  duration: number
  buffered: number
  onSeek: (to: number) => void
}) => {
  // The time under the mouse (and where, to show it there).
  const [hover, setHover] = useState<{ left: number; at: number } | null>(null)
  const share = (value: number) => `${duration ? (value / duration) * 100 : 0}%`
  if (live)
    return (
      <div className="player-progress">
        <span className="player-live">{t('player.live')}</span>
      </div>
    )
  return (
    <div className="player-progress">
      <span className="player-time">{playerTime(current)}</span>
      <div
        className="player-track"
        onPointerMove={(event) => {
          if (event.pointerType !== 'mouse' || !duration) return
          const rect = event.currentTarget.getBoundingClientRect()
          const at = Math.min(Math.max((event.clientX - rect.left) / rect.width, 0), 1)
          setHover({ left: at * rect.width, at: at * duration })
        }}
        onPointerLeave={() => setHover(null)}
      >
        <span className="player-buffered" style={{ width: share(buffered) }} />
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={current}
          onChange={(event) => onSeek(Number(event.target.value))}
          aria-label={t('player.position')}
          aria-valuetext={t('player.positionText', { current: playerTime(current), duration: playerTime(duration) })}
          style={{ '--progress': share(current) }}
        />
        {/* Where a click would take it. */}
        {hover && (
          <span className="player-hover-time" style={{ left: `${hover.left}px` }} aria-hidden="true">
            {playerTime(hover.at)}
          </span>
        )}
      </div>
      <span className="player-time">{playerTime(duration)}</span>
    </div>
  )
}
