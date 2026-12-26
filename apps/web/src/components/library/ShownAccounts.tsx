import { useEffect, useRef, useState } from 'react'
import { useFollowing } from '../../lib/library'
import { Icon } from '../Icons'
import { Link } from 'react-router'
import type { FeedEntry } from '../../lib/feed'
import { networkById } from '../../networks/registry'
import { Avatar, VerifiedBadge } from '../Avatar'
import { NetworkMark } from '../NetworkMark'
import { accountsOf, type ShownAccount } from './accounts'
import { t } from '../../lib/i18n'

const FIRST = 5
const BOTTOM_MARGIN = 20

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
      title={following ? t('shownAccounts.followingHint') : t('shownAccounts.followHint', { name: account.name })}
      aria-label={following ? t('shownAccounts.unfollow', { name: account.name }) : t('shownAccounts.follow', { name: account.name })}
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
  // The box exists only with accounts: measured from when it appears.
  const shown = accounts.length > 0
  const box = useRef<HTMLElement>(null)

  // As tall as the screen below where it is now (lower at the top of the page, then fixed
  // under the bar), leaving a margin at the bottom: the list scrolls inside.
  useEffect(() => {
    const element = box.current
    if (!element) return
    let frame = 0
    const fit = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        // Narrow screens put it above the posts, whole: no limit there.
        if (getComputedStyle(element).position !== 'sticky') return void (element.style.maxHeight = 'none')
        const top = Math.max(element.getBoundingClientRect().top, 0)
        element.style.maxHeight = `${Math.max(window.innerHeight - top - BOTTOM_MARGIN, 200)}px`
      })
    }
    fit()
    window.addEventListener('scroll', fit, { passive: true })
    window.addEventListener('resize', fit)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('scroll', fit)
      window.removeEventListener('resize', fit)
    }
  }, [shown])

  if (!accounts.length) return null
  return (
    <aside ref={box} className="shown-accounts" aria-label={t('shownAccounts.label')}>
      {/* The toggle up here, so it's always on screen however long the list. */}
      <header className="shown-accounts-head">
        <h2>{t('shownAccounts.title')}</h2>
        {accounts.length > FIRST && (
          <button type="button" className="text-button shown-accounts-more" onClick={() => setAll((value) => !value)}>
            {all ? t('shownAccounts.less') : t('shownAccounts.more', { count: accounts.length - FIRST })}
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
