import { useState } from 'react'
import { useFollowing } from '../../lib/library'
import { Icon } from '../Icons'
import { Link } from 'react-router'
import type { FeedEntry } from '../../lib/feed'
import { networkById } from '../../networks'
import { Avatar, VerifiedBadge } from '../Avatar'
import { NetworkMark } from '../NetworkMark'
import { accountsOf, type ShownAccount } from './accounts'

const FIRST = 5

// «Seguir» for an account not followed yet (it stays, as «Siguiendo», once pressed here).
const Follow = ({ account }: { account: ShownAccount & { handle: string; path: string } }) => {
  const { isFollowing, toggle } = useFollowing(account.network)
  const item = {
    kind: 'profile' as const,
    key: account.handle,
    label: `@${account.handle}`,
    sublabel: account.name !== account.handle ? account.name : undefined,
    image: account.avatar,
    path: account.path,
  }
  const following = isFollowing(item)
  const [pressed, setPressed] = useState(false)
  if (following && !pressed) return null
  return (
    <button
      type="button"
      className={following ? 'shown-account-follow saved' : 'shown-account-follow'}
      title={following ? 'Siguiendo · pulsa para dejar de seguir' : `Seguir a ${account.name}: sus novedades en «Para ti»`}
      aria-label={following ? `Dejar de seguir a ${account.name}` : `Seguir a ${account.name}`}
      aria-pressed={following}
      onClick={() => {
        setPressed(true)
        toggle(item)
      }}
    >
      <Icon name={following ? 'check' : 'plus'} size={16} />
    </button>
  )
}

const Account = ({ account }: { account: ShownAccount }) => {
  const network = networkById(account.network)
  const body = (
    <>
      <Avatar src={account.avatar} name={account.name} size={36} />
      <span className="shown-account-text">
        <span className="shown-account-name">
          <strong>{account.name}</strong>
          {account.verified && <VerifiedBadge />}
        </span>
        <small className="muted">
          {account.handle && account.handle !== account.name ? `@${account.handle} · ` : ''}
          {account.posts} {account.posts === 1 ? 'post' : 'posts'}
        </small>
      </span>
      {network && <NetworkMark network={network} size={16} />}
    </>
  )
  if (!account.path || !account.handle) return <span className="shown-account">{body}</span>
  return (
    <div className="shown-account-row">
      <Link to={account.path} className="shown-account">
        {body}
      </Link>
      <Follow account={{ ...account, handle: account.handle, path: account.path }} />
    </div>
  )
}

// The accounts whose posts are on the page: the first five, the rest with «Mostrar más».
export const ShownAccounts = ({ entries }: { entries: FeedEntry[] }) => {
  const [all, setAll] = useState(false)
  const accounts = accountsOf(entries)
  if (!accounts.length) return null
  return (
    <aside className="shown-accounts" aria-label="Cuentas de estos posts">
      {/* The toggle up here, so it's always on screen however long the list. */}
      <header className="shown-accounts-head">
        <h2>Cuentas</h2>
        {accounts.length > FIRST && (
          <button type="button" className="text-button shown-accounts-more" onClick={() => setAll((value) => !value)}>
            {all ? 'Mostrar menos' : `Mostrar más (${accounts.length - FIRST})`}
          </button>
        )}
      </header>
      <ul>
        {(all ? accounts : accounts.slice(0, FIRST)).map((account) => (
          <li key={`${account.network}:${account.handle ?? account.name}`}>
            <Account account={account} />
          </li>
        ))}
      </ul>
    </aside>
  )
}
