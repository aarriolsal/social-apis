import { Link } from 'react-router'
import type { ApiState } from '../../lib/api'
import { needsAccount } from './shared'

// What to show when an endpoint needs a TikTok account (412) or TikTok logged it out.
export const AccountNeeded = ({ expired = false, what }: { expired?: boolean; what: string }) => (
  <div className="error-state" role="status">
    <strong>{expired ? 'La sesión de TikTok ha caducado' : 'Hace falta una cuenta de TikTok'}</strong>
    <span>
      Sin sesión TikTok no deja {what}. <Link to="/perfil?tab=accounts">Conecta una cuenta en tu perfil</Link> y vuelve a intentarlo.
    </span>
  </div>
)

// What to show instead of a generic error when an account is needed.
export const AccountGate = ({ state, what }: { state: ApiState<unknown>; what: string }) =>
  needsAccount(state) && state.status === 'error' ? <AccountNeeded expired={state.error.code === 'session_expired'} what={what} /> : null
