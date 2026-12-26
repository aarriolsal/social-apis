import { useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { Async } from '../components/States'
import { ADMIN_PATH, adminApi, validUser, type AdminUser, type UserInput } from '../lib/admin'
import { apiGet, apiSend, invalidate, useApi, type ApiError } from '../lib/api'
import { formatDay, formatFullCount } from '../lib/format'
import { t } from '../lib/i18n'
import { useUpdateParams } from '../lib/useUpdateParams'
import { UserDetail } from './AdminUser'
import { RoleName, UserFields } from './AdminUserFields'

const NewUser = ({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) => {
  const [value, setValue] = useState<UserInput>({ username: '', name: '', role: 'user' })
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const create = () => {
    setSaving(true)
    setError(null)
    apiSend<{ user: { id: string } }>('POST', adminApi.users(), value)
      .then((answer) => onCreated(answer.user.id))
      .catch((caught: ApiError) => setError(caught.message))
      .finally(() => setSaving(false))
  }
  return (
    <Dialog
      open
      onClose={onClose}
      title={t('adminUsers.new')}
      size="small"
      footer={
        <>
          <button type="button" className="secondary-button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="primary-button" disabled={!validUser(value) || saving} onClick={create}>
            {t('adminUsers.create')}
          </button>
        </>
      }
    >
      <div className="admin-danger">
        <p className="muted">{t('adminUsers.newHint')}</p>
        <UserFields value={value} onChange={setValue} />
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}

// «Usuarios»: everyone, creating them, and each one's page (?user=<id>) with everything of theirs.
export const UsersTab = () => {
  const [params, update] = useUpdateParams()
  const first = useApi<{ users: AdminUser[] }>(adminApi.users())
  const [fresh, setFresh] = useState<AdminUser[] | null>(null)
  const [creating, setCreating] = useState(false)
  const selected = params.get('user')
  const reload = () => {
    invalidate(ADMIN_PATH)
    void apiGet<{ users: AdminUser[] }>(adminApi.users())
      .then((data) => setFresh(data.users))
      .catch(() => undefined)
  }

  if (selected)
    return (
      <UserDetail
        id={selected}
        onBack={() => {
          reload()
          update({ user: null })
        }}
      />
    )

  return (
    <div className="admin-users">
      <div className="admin-users-bar">
        <p className="muted">{t('adminUsers.intro')}</p>
        <button type="button" className="primary-button" onClick={() => setCreating(true)}>
          <Icon name="plus" size={16} /> {t('adminUsers.new')}
        </button>
      </div>
      <Async state={first} rows={3}>
        {(data) => (
          <ul className="admin-user-list">
            {(fresh ?? data.users).map((user) => (
              <li key={user.id}>
                <button
                  type="button"
                  className={user.disabled_at ? 'admin-user-row disabled' : 'admin-user-row'}
                  onClick={() => update({ user: user.id })}
                >
                  <span className="me-avatar small" aria-hidden="true">
                    {user.name[0]?.toUpperCase()}
                  </span>
                  <span className="admin-user-who">
                    <strong>
                      {user.name}
                      <span className={`me-role ${user.role}`}>
                        <RoleName id={user.role} />
                      </span>
                      {user.is_default && <span className="account-badge outline">{t('adminUsers.default')}</span>}
                      {user.disabled_at && <span className="account-badge warn">{t('adminUsers.disabled')}</span>}
                      {user.credentials && !user.credentials.password && (
                        <span className="account-badge outline">{t('adminUsers.noPasswordBadge')}</span>
                      )}
                    </strong>
                    <small className="muted">
                      @{user.username} · {t('adminUsers.since', { date: formatDay(user.created_at) })}
                    </small>
                  </span>
                  <span className="admin-user-counts muted">
                    {t('adminUsers.follows', { count: user.follows, formatted: formatFullCount(user.follows) })} ·{' '}
                    {t('adminUsers.visits', { count: user.visits, formatted: formatFullCount(user.visits) })}
                  </span>
                  <Icon name="chevron" size={16} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Async>
      {creating && (
        <NewUser
          onClose={() => setCreating(false)}
          onCreated={(id) => {
            setCreating(false)
            reload()
            update({ user: id })
          }}
        />
      )}
    </div>
  )
}
