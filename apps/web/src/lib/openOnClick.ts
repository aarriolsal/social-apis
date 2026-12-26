import type { MouseEvent } from 'react'
import { useLocation, useNavigate } from 'react-router'

// What already does something of its own inside a post (and the viewer, which React events
// reach from its portal): a click there doesn't open the post.
const INTERACTIVE = 'a, button, input, textarea, select, label, summary, video, audio, [role="button"], .player, .lightbox'

// A click anywhere else on a post opens it (Ctrl/⌘ or the middle button: in a new tab);
// not when the click ends selecting text, nor on the post's own page.
export const useOpenOnClick = (path: string | null) => {
  const navigate = useNavigate()
  const location = useLocation()
  const open = (event: MouseEvent<HTMLElement>) => {
    if (!path || location.pathname === path) return
    if (event.target instanceof Element && event.target.closest(INTERACTIVE)) return
    if (window.getSelection()?.toString()) return
    if (event.ctrlKey || event.metaKey || event.button === 1) window.open(path, '_blank', 'noopener')
    else if (event.button === 0) void navigate(path)
  }
  return { onClick: open, onAuxClick: open, className: path && location.pathname !== path ? 'opens-post' : '' }
}
