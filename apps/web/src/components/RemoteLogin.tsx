import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react'
import { ACCOUNTS_PATH } from '../lib/api'

type Frame = { data: string; width: number; height: number; popup: boolean }

// Keys sent as keys (the rest of what is typed goes as text).
const SPECIAL = new Set(['Enter', 'Backspace', 'Delete', 'Tab', 'Escape', 'ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'Home', 'End'])

// The network's login page, running in the server's Chrome (when it has no screen, as
// in Docker): shows its frames and sends clicks, scroll and keys to it.
export const RemoteLogin = ({ network }: { network: string }) => {
  const [frame, setFrame] = useState<Frame | null>(null)
  const [focused, setFocused] = useState(false)
  const [text, setText] = useState('')
  const screen = useRef<HTMLDivElement>(null)
  const pressed = useRef(false)
  const lastMove = useRef(0)
  const queue = useRef(Promise.resolve())
  const base = `${ACCOUNTS_PATH}/${network}/remote`

  useEffect(() => {
    const events = new EventSource(`${base}/stream`)
    events.addEventListener('frame', (event) => setFrame(JSON.parse((event as MessageEvent<string>).data)))
    events.addEventListener('end', () => events.close())
    return () => events.close()
  }, [base])

  // In order, one after another (a click is down + up; text must not overtake it).
  const send = (body: Record<string, unknown>) => {
    queue.current = queue.current.then(() =>
      fetch(`${base}/input`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
        .then(() => {})
        .catch(() => {}),
    )
  }

  // From the shown (scaled) image to the page's coordinates.
  const point = (event: { clientX: number; clientY: number }) => {
    const rect = screen.current!.getBoundingClientRect()
    const width = frame?.width ?? rect.width
    const height = frame?.height ?? rect.height
    return {
      x: Math.round(Math.min(Math.max(((event.clientX - rect.left) / rect.width) * width, 0), width)),
      y: Math.round(Math.min(Math.max(((event.clientY - rect.top) / rect.height) * height, 0), height)),
    }
  }

  const onPointer = (action: 'down' | 'up' | 'move') => (event: PointerEvent<HTMLDivElement>) => {
    if (action === 'move') {
      // Only while dragging (sliders), and at most ~20 per second.
      if (!pressed.current || Date.now() - lastMove.current < 50) return
      lastMove.current = Date.now()
    }
    if (action === 'down') {
      pressed.current = true
      screen.current?.focus()
      event.currentTarget.setPointerCapture(event.pointerId)
    }
    if (action === 'up') pressed.current = false
    send({ type: 'mouse', action, ...point(event), pressed: pressed.current })
  }

  // Scrolling the page inside (the wheel must not scroll this page instead).
  useEffect(() => {
    const element = screen.current
    if (!element) return
    const onWheel = (event: WheelEvent) => {
      event.preventDefault()
      send({ type: 'wheel', ...point(event), dx: event.deltaX, dy: event.deltaY })
    }
    element.addEventListener('wheel', onWheel, { passive: false })
    return () => element.removeEventListener('wheel', onWheel)
  })

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const ctrl = event.ctrlKey || event.metaKey
    if (ctrl && event.key.toLowerCase() === 'v') return // the paste event sends it
    if (ctrl && event.key.toLowerCase() === 'a') send({ type: 'key', key: 'a', ctrl: true })
    else if (SPECIAL.has(event.key)) send({ type: 'key', key: event.key })
    else if (event.key.length === 1 && !ctrl && !event.altKey) send({ type: 'text', text: event.key })
    else if (event.key.length === 1 && event.altKey && !ctrl) send({ type: 'text', text: event.key })
    else return
    event.preventDefault()
  }

  const sendTyped = () => {
    if (text) send({ type: 'text', text })
    setText('')
  }

  return (
    <div className="remote-login">
      <div className="remote-toolbar">
        <button type="button" className="text-button" onClick={() => send({ type: 'nav', action: 'back' })}>
          ← Atrás
        </button>
        {frame?.popup && (
          <button type="button" className="text-button" onClick={() => send({ type: 'nav', action: 'close' })}>
            Cerrar ventana emergente
          </button>
        )}
        <button type="button" className="text-button" onClick={() => send({ type: 'nav', action: 'home' })}>
          Volver al inicio de sesión
        </button>
        <span className="muted remote-note">Los enlaces que salen del login no se abren.</span>
      </div>
      <div
        ref={screen}
        className={`remote-screen${focused ? ' focused' : ''}`}
        style={{ aspectRatio: frame ? `${frame.width} / ${frame.height}` : '1100 / 820' }}
        tabIndex={0}
        role="application"
        aria-label="Página de inicio de sesión"
        onPointerDown={onPointer('down')}
        onPointerUp={onPointer('up')}
        onPointerMove={onPointer('move')}
        onContextMenu={(event: MouseEvent) => event.preventDefault()}
        onKeyDown={onKeyDown}
        onPaste={(event) => {
          const pasted = event.clipboardData.getData('text')
          if (pasted) send({ type: 'text', text: pasted })
          event.preventDefault()
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
      >
        {frame ? (
          <img src={`data:image/jpeg;base64,${frame.data}`} alt="" draggable={false} />
        ) : (
          <p className="muted">Cargando la página de login…</p>
        )}
      </div>
      <p className="muted remote-hint">
        {focused ? 'Teclado conectado: lo que escribas va a la página.' : 'Haz clic en la página para escribir en ella.'} En el móvil, usa
        este campo:
      </p>
      <div className="remote-keys">
        <input
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              sendTyped()
            }
          }}
          placeholder="Texto para el campo seleccionado"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
        />
        <button type="button" className="text-button" onClick={sendTyped}>
          Enviar texto
        </button>
        <button type="button" className="text-button" onClick={() => send({ type: 'key', key: 'Backspace' })}>
          ⌫
        </button>
        <button type="button" className="text-button" onClick={() => send({ type: 'key', key: 'Tab' })}>
          Tab
        </button>
        <button type="button" className="text-button" onClick={() => send({ type: 'key', key: 'Enter' })}>
          Intro
        </button>
      </div>
    </div>
  )
}
