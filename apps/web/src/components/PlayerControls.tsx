import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { CONTROL_SIZES, splitControls } from '../lib/playerControls'
import { Icon } from './Icons'
import type { IconName } from '../lib/icons'
import { t } from '../lib/i18n'

// The row's padding on each side (in .player-controls), part of the width the buttons share.
const PADDING = 10

// A button of the player. `important`: it stays in the row when they don't all fit (the others
// go to the «⋯» menu). `pressed`: on or off (subtitles…). A link (`href`) downloads a file.
export type PlayerControl = {
  id: string
  label: string
  icon: IconName
  important: boolean
  title?: string
  pressed?: boolean
  className?: string
} & ({ onSelect: () => void } | { href: string; download: string })

// The «⋯» menu: a list of actions the keyboard can go through (arrows, Home, End), closed with
// Escape, a click outside or once an action is chosen, the focus then back on «⋯».
const ControlsMenu = ({ controls }: { controls: PlayerControl[] }) => {
  const [open, setOpen] = useState(false)
  const trigger = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const items = () => Array.from(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? [])

  const close = (focus = true) => {
    setOpen(false)
    if (focus) trigger.current?.focus()
  }

  useEffect(() => {
    if (!open) return
    items()[0]?.focus()
    const onDown = (event: PointerEvent) => {
      const target = event.target instanceof Node ? event.target : null
      if (!menu.current?.contains(target) && !trigger.current?.contains(target)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [open])

  const onKeyDown = (event: KeyboardEvent) => {
    // The player's own keys (space, arrows) don't act while in the menu.
    event.stopPropagation()
    const list = items()
    const at = list.findIndex((item) => item === document.activeElement)
    const moves: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: list.length - 1 }
    if (event.key in moves) {
      event.preventDefault()
      list[(moves[event.key] + list.length) % list.length]?.focus()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      close()
    } else if (event.key === 'Tab') close(false)
  }

  return (
    <div className="player-menu-wrap">
      <button
        ref={trigger}
        type="button"
        aria-label={t('player.moreOptions')}
        title={t('player.moreOptions')}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <Icon name="more" size={18} />
      </button>
      {open && (
        <div ref={menu} className="player-menu" role="menu" aria-label={t('player.moreOptions')} onKeyDown={onKeyDown}>
          {controls.map((control) => {
            const content = (
              <>
                <Icon name={control.icon} size={16} />
                <span>{control.label}</span>
                {control.pressed && <Icon name="check" size={14} />}
              </>
            )
            const role = control.pressed === undefined ? 'menuitem' : 'menuitemcheckbox'
            return 'href' in control ? (
              <a key={control.id} role={role} tabIndex={-1} href={control.href} download={control.download} onClick={() => close()}>
                {content}
              </a>
            ) : (
              <button
                key={control.id}
                type="button"
                role={role}
                tabIndex={-1}
                aria-checked={control.pressed}
                onClick={() => {
                  control.onSelect()
                  close()
                }}
              >
                {content}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

const ControlButton = ({ control }: { control: PlayerControl }) =>
  'href' in control ? (
    <a
      href={control.href}
      download={control.download}
      aria-label={control.label}
      title={control.title ?? control.label}
      className={control.className}
    >
      <Icon name={control.icon} size={18} />
    </a>
  ) : (
    <button
      type="button"
      onClick={control.onSelect}
      aria-label={control.label}
      title={control.title ?? control.label}
      aria-pressed={control.pressed}
      className={control.className}
    >
      <Icon name={control.icon} size={18} />
    </button>
  )

// The player's controls: its position and times on a row of its own, as wide as the player, and
// under it play and the buttons, those that don't fit in the «⋯» menu (see splitControls).
export const PlayerControls = ({ track, play, controls }: { track: ReactNode; play: ReactNode; controls: PlayerControl[] }) => {
  const row = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState<number | null>(null)
  useEffect(() => {
    const element = row.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width + 2 * PADDING))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  // Until it's measured, as if everything fit (it's measured before it's painted).
  const split = width === null ? { inline: controls, menu: [] } : splitControls(controls, width, CONTROL_SIZES)

  return (
    <div className="player-controls" onClick={(event) => event.stopPropagation()}>
      {track}
      <div ref={row} className="player-controls-row">
        {play}
        <span className="player-controls-gap" />
        {split.inline.map((control) => (
          <ControlButton key={control.id} control={control} />
        ))}
        {split.menu.length > 0 && <ControlsMenu controls={split.menu} />}
      </div>
    </div>
  )
}
