import { useState } from 'react'
import { Link } from 'react-router'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { Async, Empty } from '../components/States'
import { Switch } from '../components/Switch'
import { ADMIN_PATH, adminApi, validUser, type AdminUserDetail, type Credentials, type UserInput } from '../lib/admin'
import { apiGet, apiSend, invalidate, useApi, type ApiError } from '../lib/api'
import { formatDate, formatRelative } from '../lib/format'
import { t } from '../lib/i18n'
import type { AppUser } from '../lib/me'
import { anyNetworkById } from '../networks'
import { RoleName, UserFields } from './AdminUserFields'
import { NetworkAccounts } from './ProfileAccounts'

const SHOWN = 50

// A preference's name, as Perfil → Ajustes calls it.
const SETTING_NAMES: Record<string, string> = {
  theme: t('settings.theme'),
  language: t('settings.language'),
  sidebar: t('settings.sidebar'),
  autoplay: t('settings.autoplay'),
  subtitles: t('settings.subtitles'),
  history: t('settings.keepHistory'),
}

// What they follow, or what they opened: the latest, each linking to its page.
const Items = ({ items, empty }: { items: AdminUserDetail['favorites']; empty: string }) => {
  if (!items.length) return <Empty>{empty}</Empty>
  return (
    <>
      <ul className="admin-items">
        {items.slice(0, SHOWN).map((item) => {
          const network = anyNetworkById(item.network)
          return (
            <li key={`${item.network} ${item.kind} ${item.key}`}>
              {network ? <NetworkMark network={network} size={18} /> : <Icon name="search" size={18} />}
              <Link to={item.path}>{item.label}</Link>
              {item.sublabel && <small className="muted">{item.sublabel}</small>}
              {item.at > 0 && (
                <time className="muted" dateTime={new Date(item.at).toISOString()}>
                  {formatRelative(new Date(item.at).toISOString())}
                </time>
              )}
            </li>
          )
        })}
      </ul>
      {items.length > SHOWN && <p className="muted">{t('adminUsers.andMore', { count: items.length - SHOWN })}</p>}
    </>
  )
}

const Edit = ({ user, onSaved }: { user: AppUser; onSaved: (user: AppUser) => void }) => {
  const initial: UserInput = { username: user.username, name: user.name, role: user.role }
  const [value, setValue] = useState(initial)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const changed = value.username !== user.username || value.name !== user.name || value.role !== user.role
  const send = (change: Record<string, unknown>) =>
    apiSend<{ user: AppUser }>('PATCH', adminApi.user(user.id), change)
      .then((answer) => {
        setError(null)
        setSaved(true)
        onSaved(answer.user)
      })
      .catch((caught: ApiError) => setError(caught.message))
  return (
    <section className="admin-card">
      <header>
        <h2>{t('profile.accountData')}</h2>
      </header>
      <UserFields
        value={value}
        onChange={(next) => {
          setValue(next)
          setSaved(false)
        }}
      />
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('adminUsers.enabled')}</strong>
          <small className="muted">{user.is_default ? t('adminUsers.defaultHint') : t('adminUsers.enabledHint')}</small>
        </div>
        <Switch
          checked={!user.disabled_at}
          disabled={user.is_default}
          onChange={() => void send({ disabled: !user.disabled_at })}
          label={t('adminUsers.enabled')}
        />
      </div>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <div className="collect-settings-foot">
        {saved && !changed && <span className="account-badge ok">{t('collectPage.saved')}</span>}
        <button type="button" className="secondary-button" disabled={!changed} onClick={() => setValue(initial)}>
          {t('collectPage.undo')}
        </button>
        <button type="button" className="primary-button" disabled={!changed || !validUser(value)} onClick={() => void send(value)}>
          {t('collectPage.save')}
        </button>
      </div>
    </section>
  )
}

// How they sign in: whether they have a password and a second factor; a link for them to
// choose a password (shown once, here), and taking away a second factor they lost.
const Access = ({ user, credentials, onChanged }: { user: AppUser; credentials: Credentials; onChanged: () => void }) => {
  const [link, setLink] = useState<{ url: string; expires_at: string } | null>(null)
  const [removing, setRemoving] = useState(false)
  const [ending, setEnding] = useState(false)
  const [ended, setEnded] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const makeLink = () =>
    apiSend<{ url: string; expires_at: string }>('POST', adminApi.resetLink(user.id))
      .then((made) => {
        setError(null)
        setLink(made)
      })
      .catch((caught: ApiError) => setError(caught.message))
  const removeTotp = () =>
    apiSend('POST', adminApi.removeTotp(user.id))
      .then(onChanged)
      .catch((caught: ApiError) => setError(caught.message))
  if (!credentials) return null
  return (
    <section className="admin-card">
      <header>
        <h2>{t('adminUsers.access')}</h2>
      </header>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('auth.password')}</strong>
          <small className="muted">{credentials.password ? t('adminUsers.hasPassword') : t('adminUsers.noPassword')}</small>
        </div>
        <button type="button" className="secondary-button" disabled={Boolean(user.disabled_at)} onClick={() => void makeLink()}>
          {credentials.password ? t('adminUsers.resetLink') : t('adminUsers.firstLink')}
        </button>
      </div>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('adminUsers.secondFactor')}</strong>
          <small className="muted">
            {credentials.totp ? t('adminUsers.hasTotp') : user.role === 'admin' ? t('adminUsers.totpPending') : t('adminUsers.noTotp')}
          </small>
        </div>
        {credentials.totp && (
          <button type="button" className="secondary-button danger" onClick={() => setRemoving(true)}>
            {t('adminUsers.removeTotp')}
          </button>
        )}
      </div>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('adminUsers.sessionsTitle')}</strong>
          <small className="muted">{t('adminUsers.endSessionsHint')}</small>
        </div>
        <button type="button" className="secondary-button danger" disabled={ended} onClick={() => setEnding(true)}>
          {t('adminUsers.endSessions')}
        </button>
      </div>
      {error && (
        <p className="admin-error" role="alert">
          {error}
        </p>
      )}
      <ConfirmDialog
        open={ending}
        title={t('adminUsers.endSessions')}
        confirmLabel={t('adminUsers.endSessions')}
        danger
        onConfirm={() =>
          void apiSend('POST', adminApi.endSessions(user.id))
            .then(() => setEnded(true))
            .catch((caught: ApiError) => setError(caught.message))
        }
        onCancel={() => setEnding(false)}
      >
        <p>{t('adminUsers.endSessionsHint')}</p>
      </ConfirmDialog>
      <Dialog
        open={link !== null}
        onClose={() => {
          setLink(null)
          onChanged()
        }}
        title={t('adminUsers.linkTitle', { username: user.username })}
        size="small"
      >
        {link && (
          <div className="auth-steps">
            <p>{t('adminUsers.linkHint', { date: formatDate(link.expires_at) })}</p>
            <code className="auth-secret">{link.url}</code>
            <div className="auth-actions">
              <button type="button" className="primary-button" onClick={() => void navigator.clipboard?.writeText(link.url)}>
                {t('auth.copyCodes')}
              </button>
            </div>
          </div>
        )}
      </Dialog>
      <ConfirmDialog
        open={removing}
        title={t('adminUsers.removeTotpTitle', { username: user.username })}
        confirmLabel={t('adminUsers.removeTotp')}
        danger
        onConfirm={() => void removeTotp()}
        onCancel={() => setRemoving(false)}
      >
        <p>{t('adminUsers.removeTotpHint')}</p>
      </ConfirmDialog>
    </section>
  )
}

const Delete = ({ user, onDeleted }: { user: AppUser; onDeleted: () => void }) => {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [error, setError] = useState<string | null>(null)
  const remove = () =>
    apiSend('DELETE', adminApi.user(user.id), { confirm: typed })
      .then(onDeleted)
      .catch((caught: ApiError) => setError(caught.message))
  return (
    <section className="admin-card admin-danger-zone">
      <p className="admin-danger-title">{t('admin.db.dangerZone')}</p>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('adminUsers.delete')}</strong>
          <small className="muted">{user.is_default ? t('adminUsers.defaultHint') : t('adminUsers.deleteHint')}</small>
        </div>
        <button type="button" className="primary-button danger" disabled={user.is_default} onClick={() => setOpen(true)}>
          {t('adminUsers.delete')}
        </button>
      </div>
      {open && (
        <Dialog
          open
          onClose={() => setOpen(false)}
          title={t('adminUsers.deleteTitle', { name: user.name })}
          size="small"
          footer={
            <>
              <button type="button" className="secondary-button" onClick={() => setOpen(false)}>
                {t('common.cancel')}
              </button>
              <button type="button" className="primary-button danger" disabled={typed !== user.username} onClick={() => void remove()}>
                {t('adminUsers.delete')}
              </button>
            </>
          }
        >
          <div className="admin-danger">
            <p>{t('adminUsers.deleteHint')}</p>
            <label className="admin-confirm">
              <span>{t('admin.db.typeToConfirm', { word: user.username })}</span>
              <input
                className="admin-input"
                value={typed}
                onChange={(event) => setTyped(event.target.value)}
                autoComplete="off"
                spellCheck={false}
              />
            </label>
            {error && (
              <p className="admin-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </Dialog>
      )}
    </section>
  )
}

// One user's page in the administration: their details, their accounts (managed as they'd do
// it), what they follow, their history and their preferences.
export const UserDetail = ({ id, onBack }: { id: string; onBack: () => void }) => {
  const first = useApi<AdminUserDetail>(adminApi.user(id))
  const [fresh, setFresh] = useState<AdminUserDetail | null>(null)
  const reload = () => {
    invalidate(ADMIN_PATH)
    void apiGet<AdminUserDetail>(adminApi.user(id))
      .then(setFresh)
      .catch(() => undefined)
  }
  return (
    <div className="admin-user">
      <button type="button" className="link-button admin-back" onClick={onBack}>
        <Icon name="back" size={14} /> {t('adminUsers.all')}
      </button>
      <Async state={first} rows={3}>
        {(loaded) => {
          const { user, favorites, history, credentials } = fresh ?? loaded
          const settings = Object.entries(user.settings)
          return (
            <>
              <header className="me-header">
                <span className="me-avatar" aria-hidden="true">
                  {user.name[0]?.toUpperCase()}
                </span>
                <div className="me-title">
                  <h1>
                    {user.name}
                    <span className={`me-role ${user.role}`}>
                      <RoleName id={user.role} />
                    </span>
                    {user.disabled_at && <span className="account-badge warn">{t('adminUsers.disabled')}</span>}
                  </h1>
                  <p className="muted">
                    @{user.username} · {t('adminUsers.since', { date: formatDate(user.created_at) })}
                  </p>
                </div>
              </header>
              <Edit key={`${user.username} ${user.name} ${user.role} ${user.disabled_at}`} user={user} onSaved={reload} />
              <Access user={user} credentials={credentials} onChanged={reload} />
              <section className="admin-card">
                <header>
                  <h2>{t('profile.accounts')}</h2>
                </header>
                <p className="muted">{t('adminUsers.accountsHint')}</p>
                <NetworkAccounts base={adminApi.userAccounts(user.id)} own={false} />
              </section>
              <section className="admin-card">
                <header>
                  <h2>
                    {t('profile.following')} <span className="muted">{favorites.length}</span>
                  </h2>
                </header>
                <Items items={favorites} empty={t('adminUsers.noFollows')} />
              </section>
              <section className="admin-card">
                <header>
                  <h2>
                    {t('profile.history')} <span className="muted">{history.length}</span>
                  </h2>
                </header>
                <Items items={history} empty={t('adminUsers.noHistory')} />
              </section>
              <section className="admin-card">
                <header>
                  <h2>{t('profile.settings')}</h2>
                </header>
                {settings.length ? (
                  <dl className="admin-facts">
                    {settings.map(([key, value]) => (
                      <div key={key} className="admin-fact">
                        <dt>{SETTING_NAMES[key] ?? key}</dt>
                        <dd>
                          <code>{String(value)}</code>
                        </dd>
                      </div>
                    ))}
                  </dl>
                ) : (
                  <Empty>{t('adminUsers.noSettings')}</Empty>
                )}
              </section>
              <Delete user={user} onDeleted={onBack} />
            </>
          )
        }}
      </Async>
    </div>
  )
}
