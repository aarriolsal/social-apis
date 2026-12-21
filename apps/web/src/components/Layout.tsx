import { useState, type FormEvent } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'
import { resolveThreadsInput } from '../lib/format'
import { NETWORKS } from '../networks'
import { Icon } from './Icons'

const SearchBox = () => {
  const navigate = useNavigate()
  const [value, setValue] = useState('')

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const target = resolveThreadsInput(value)
    if (target) navigate(target)
  }

  return (
    <form className="search-box" onSubmit={submit} role="search">
      <Icon name="search" size={18} />
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        placeholder="@usuario, #tag, enlace de un post o texto…"
        aria-label="Buscar en Threads"
      />
    </form>
  )
}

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
    </aside>
    <div className="content">
      <header className="topbar">
        <SearchBox />
      </header>
      <main className="page">
        <Outlet />
      </main>
    </div>
  </div>
)
