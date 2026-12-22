import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import type { ApiState } from '../../lib/api'
import { needsAccount } from './shared'

// What to show when an endpoint needs a TikTok account (412) or TikTok logged it out.
export const AccountNeeded = ({ expired = false, what }: { expired?: boolean; what: string }) => (
  <div className="error-state" role="status">
    <strong>{expired ? 'La sesión de TikTok ha caducado' : 'Hace falta una cuenta de TikTok'}</strong>
    <span>
      Sin sesión TikTok no deja {what}. <Link to="/accounts">Conecta una cuenta en «Cuentas»</Link> y vuelve a intentarlo.
    </span>
  </div>
)

const formatWait = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

// TikTok asked the server's browser for a captcha (never solved automatically). The server
// says how long to wait; then this asks again by itself (`onRetry`).
export const CaptchaNotice = ({ retryAfter, onRetry }: { retryAfter: number | null; onRetry?: () => void }) => {
  const [left, setLeft] = useState(retryAfter ?? 0)
  // The latest callback, so a new function on each render does not restart the countdown.
  const retry = useRef(onRetry)
  useEffect(() => {
    retry.current = onRetry
  })
  const canRetry = Boolean(onRetry)

  useEffect(() => {
    if (!canRetry || !retryAfter) return
    const until = Date.now() + retryAfter * 1000
    const timer = setInterval(() => {
      const seconds = Math.max(0, Math.ceil((until - Date.now()) / 1000))
      setLeft(seconds)
      if (seconds === 0) {
        clearInterval(timer)
        retry.current?.()
      }
    }, 1000)
    return () => clearInterval(timer)
  }, [retryAfter, canRetry])

  return (
    <div className="error-state" role="status">
      <strong>TikTok ha pedido un captcha</strong>
      <span>
        TikTok ha pedido un captcha al navegador del servidor, así que espera un rato antes de volver a pedir esto; lo ya cargado
        se sigue viendo.{' '}
        {onRetry && retryAfter ? <>Se volverá a intentar solo en {formatWait(left)}.</> : 'Vuelve a intentarlo más tarde.'}
      </span>
    </div>
  )
}

// What to show instead of a generic error: an account is needed, or a captcha (retried
// with `onRetry` once the wait is over).
export const AccountGate = ({ state, what, onRetry }: { state: ApiState<unknown>; what: string; onRetry?: () => void }) => {
  if (state.status !== 'error') return null
  if (state.error.code === 'captcha') return <CaptchaNotice retryAfter={state.error.retryAfter} onRetry={onRetry} />
  return needsAccount(state) ? <AccountNeeded expired={state.error.code === 'session_expired'} what={what} /> : null
}
