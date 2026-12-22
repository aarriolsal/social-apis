import { Link, NavLink, Outlet } from 'react-router'
import { apiSend, invalidate } from '../lib/api'
import { globalSearch } from '../lib/globalSearch'
import { NETWORKS } from '../networks'
import { SmartSearch } from './SmartSearch'

// Created once: SmartSearch reruns its suggestions when `source` changes.
const GLOBAL_SEARCH = globalSearch(NETWORKS)

export const Layout = () => (
  <div className="app">
    <aside className="sidebar">
      <Link to="/" className="brand">
        Social APIs
      </Link>
      <nav aria-label="Redes">
        {NETWORKS.map((network) =>
          network.enabled ? (
            <NavLink key={network.id} to={network.path} className="nav-item">
              {network.name}
            </NavLink>
          ) : (
            <span key={network.id} className="nav-item disabled" title="Próximamente">
              {network.name}
              <small>pronto</small>
            </span>
          ),
        )}
      </nav>
      <nav aria-label="Aplicación" className="sidebar-footer">
        <NavLink to="/accounts" className="nav-item">
          Cuentas
        </NavLink>
        <button
          type="button"
          className="nav-item nav-button"
          onClick={async () => {
            await apiSend('POST', '/api/auth/logout').catch(() => {})
            invalidate()
            window.location.assign('/')
          }}
        >
          Cerrar sesión
        </button>
      </nav>
    </aside>
    <div className="content">
      <header className="topbar">
        <SmartSearch source={GLOBAL_SEARCH} />
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  </div>
)
