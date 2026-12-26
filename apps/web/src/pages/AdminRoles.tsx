import { useState } from 'react'
import { ROLE_ID } from '@social-apis/core'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { Async } from '../components/States'
import { ADMIN_PATH, adminApi, type AdminRole } from '../lib/admin'
import { apiGet, apiSend, invalidate, useApi, type ApiError } from '../lib/api'
import { t } from '../lib/i18n'
import { roleIdOf } from '../lib/roles'
import { useUpdateParams } from '../lib/useUpdateParams'
import { roleName } from '../lib/user'
import { RoleDetail } from './AdminRole'

// The role's id (made from its name until edited), and whether another role has it.
const IdField = ({ id, taken, onChange }: { id: string; taken: boolean; onChange: (id: string) => void }) => (
  <label className="admin-confirm">
    <span>{t('adminRoles.id')}</span>
    <input
      className="admin-input"
      value={id}
      maxLength={32}
      autoComplete="off"
      spellCheck={false}
      onChange={(event) => onChange(event.target.value.toLowerCase())}
    />
    <small className="muted">{taken ? t('adminRoles.idTaken') : t('adminRoles.idHint')}</small>
  </label>
)

// Whose permissions the new role starts with (or none).
const BaseField = ({ roles, base, onChange }: { roles: AdminRole[]; base: string; onChange: (id: string) => void }) => (
  <label className="admin-confirm">
    <span>{t('adminRoles.basedOn')}</span>
    <select className="admin-input" value={base} onChange={(event) => onChange(event.target.value)}>
      <option value="">{t('adminRoles.noPermissions')}</option>
      {roles.map((role) => (
        <option key={role.id} value={role.id}>
          {roleName(role.id, role.name)}
        </option>
      ))}
    </select>
  </label>
)

const NewRole = ({ roles, onClose, onCreated }: { roles: AdminRole[]; onClose: () => void; onCreated: (id: string) => void }) => {
  const [name, setName] = useState('')
  const [id, setId] = useState('')
  const [idTouched, setIdTouched] = useState(false)
  const [description, setDescription] = useState('')
  // Starts with another role's permissions (the user one's, by default).
  const [base, setBase] = useState('user')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const shownId = idTouched ? id : roleIdOf(name)
  const valid = name.trim().length > 0 && ROLE_ID.test(shownId) && !roles.some((role) => role.id === shownId)

  const create = () => {
    setSaving(true)
    setError(null)
    const permissions = roles.find((role) => role.id === base)?.permissions ?? []
    apiSend<{ role: AdminRole }>('POST', adminApi.roles(), { id: shownId, name: name.trim(), description, permissions })
      .then((answer) => onCreated(answer.role.id))
      .catch((caught: ApiError) => setError(caught.message))
      .finally(() => setSaving(false))
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('adminRoles.new')}
      size="small"
      footer={
        <>
          <button type="button" className="secondary-button" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="primary-button" disabled={!valid || saving} onClick={create}>
            {t('adminUsers.create')}
          </button>
        </>
      }
    >
      <div className="admin-danger">
        <p className="muted">{t('adminRoles.newHint')}</p>
        <div className="admin-user-fields">
          <label className="admin-confirm">
            <span>{t('profile.name')}</span>
            <input className="admin-input" value={name} maxLength={60} onChange={(event) => setName(event.target.value)} />
          </label>
          <IdField
            id={shownId}
            taken={roles.some((role) => role.id === shownId)}
            onChange={(value) => {
              setIdTouched(true)
              setId(value)
            }}
          />
          <label className="admin-confirm">
            <span>{t('adminRoles.description')}</span>
            <textarea
              className="admin-input"
              value={description}
              maxLength={300}
              rows={2}
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <BaseField roles={roles} base={base} onChange={setBase} />
        </div>
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}

// «Roles»: what each kind of user may do. The list, creating one, and each one's page
// (?role=<id>) to choose its permissions.
export const RolesTab = () => {
  const [params, update] = useUpdateParams()
  const first = useApi<{ roles: AdminRole[] }>(adminApi.roles())
  const [fresh, setFresh] = useState<AdminRole[] | null>(null)
  const [creating, setCreating] = useState(false)
  const selected = params.get('role')
  const reload = () => {
    invalidate(ADMIN_PATH)
    void apiGet<{ roles: AdminRole[] }>(adminApi.roles())
      .then((data) => setFresh(data.roles))
      .catch(() => undefined)
  }

  return (
    <Async state={first} rows={3}>
      {(data) => {
        const roles = fresh ?? data.roles
        if (selected)
          return (
            <RoleDetail
              id={selected}
              roles={roles}
              onChanged={reload}
              onBack={() => {
                reload()
                update({ role: null })
              }}
            />
          )
        return (
          <div className="admin-users">
            <div className="admin-users-bar">
              <p className="muted">{t('adminRoles.intro')}</p>
              <button type="button" className="primary-button" onClick={() => setCreating(true)}>
                <Icon name="plus" size={16} /> {t('adminRoles.new')}
              </button>
            </div>
            <ul className="admin-user-list">
              {roles.map((role) => (
                <li key={role.id}>
                  <button type="button" className="admin-user-row" onClick={() => update({ role: role.id })}>
                    <span className="admin-role-icon" aria-hidden="true">
                      <Icon name={role.locked ? 'shield' : 'users'} size={20} />
                    </span>
                    <span className="admin-user-who">
                      <strong>
                        {roleName(role.id, role.name)}
                        {role.built_in && <span className="account-badge outline">{t('adminRoles.builtIn')}</span>}
                      </strong>
                      <small className="muted">
                        {role.description || (role.locked ? t('adminRoles.lockedHint') : <code>{role.id}</code>)}
                      </small>
                    </span>
                    <span className="admin-user-counts muted">
                      {role.locked ? t('adminRoles.everything') : t('adminRoles.permissionCount', { count: role.permissions.length })} ·{' '}
                      {t('adminRoles.userCount', { count: role.users })}
                    </span>
                    <Icon name="chevron" size={16} />
                  </button>
                </li>
              ))}
            </ul>
            {creating && (
              <NewRole
                roles={roles}
                onClose={() => setCreating(false)}
                onCreated={(id) => {
                  setCreating(false)
                  reload()
                  update({ role: id })
                }}
              />
            )}
          </div>
        )
      }}
    </Async>
  )
}
