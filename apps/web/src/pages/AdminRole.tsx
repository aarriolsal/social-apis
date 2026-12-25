import { useState } from 'react'
import { ALL_NETWORKS_PERMISSION, networkPermission, withImplied, type FixedPermission, type PermissionGroup } from '@social-apis/core'
import { Checkbox } from '../components/Checkbox'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { NotFound } from '../components/NotFound'
import { Switch } from '../components/Switch'
import { adminApi, type AdminRole } from '../lib/admin'
import { apiSend, type ApiError } from '../lib/api'
import { t } from '../lib/i18n'
import { permissionLabel, permissionNote, permissionsOf, requiredBy } from '../lib/roles'
import { roleName } from '../lib/user'
// Every network, also those turned off: a role may use them once they're on again.
import { EVERY_NETWORK as networks } from '../networks'

type Editing = { name: string; description: string; permissions: string[] }

const same = (a: Editing, b: Editing) =>
  a.name === b.name && a.description === b.description && [...a.permissions].sort().join() === [...b.permissions].sort().join()

// The networks a role may use: all of them (also those added later) or some.
const NetworkPermissions = ({ value, locked, onChange }: { value: string[]; locked: boolean; onChange: (value: string[]) => void }) => {
  const all = value.includes(ALL_NETWORKS_PERMISSION)
  const without = value.filter((permission) => !permission.startsWith('network.'))
  return (
    <div className="role-networks">
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('adminRoles.allNetworks')}</strong>
          <small className="muted">{t('adminRoles.allNetworksNote')}</small>
        </div>
        <Switch
          checked={all}
          disabled={locked}
          label={t('adminRoles.allNetworks')}
          onChange={() => onChange(all ? without : [...without, ALL_NETWORKS_PERMISSION])}
        />
      </div>
      <div className="role-network-list">
        {networks.map((network) => {
          const permission = networkPermission(network.id)
          const checked = all || value.includes(permission)
          return (
            <Checkbox
              key={network.id}
              checked={checked}
              disabled={locked || all}
              onChange={() => onChange(checked ? value.filter((item) => item !== permission) : [...value, permission])}
            >
              <span className="role-network">
                <NetworkMark network={network} size={18} /> {network.name}
              </span>
            </Checkbox>
          )
        })}
      </div>
    </div>
  )
}

// One group of permissions, each with what it allows. One that another checked permission
// needs stays checked (and says which).
const PermissionList = ({
  group,
  value,
  locked,
  onChange,
}: {
  group: PermissionGroup
  value: string[]
  locked: boolean
  onChange: (value: string[]) => void
}) => {
  const needed = requiredBy(value)
  const toggle = (id: FixedPermission) => onChange(value.includes(id) ? value.filter((item) => item !== id) : withImplied([...value, id]))
  return (
    <ul className="role-permissions">
      {permissionsOf(group).map((id) => {
        const by = needed.get(id)
        return (
          <li key={id}>
            <Checkbox checked={value.includes(id)} disabled={locked || Boolean(by)} onChange={() => toggle(id)}>
              <span className="role-permission">
                <span>{permissionLabel(id)}</span>
                <small className="muted">
                  {permissionNote(id)}
                  {by && ` ${t('adminRoles.neededBy', { names: by.map(permissionLabel).join(', ') })}`}
                </small>
              </span>
            </Checkbox>
          </li>
        )
      })}
    </ul>
  )
}

const DeleteRole = ({ role, onDeleted }: { role: AdminRole; onDeleted: () => void }) => {
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const why = role.built_in ? t('adminRoles.builtInNoDelete') : role.users ? t('adminRoles.inUse', { count: role.users }) : null
  return (
    <section className="admin-card admin-danger-zone">
      <p className="admin-danger-title">{t('admin.db.dangerZone')}</p>
      <div className="settings-row">
        <div className="settings-text">
          <strong>{t('adminRoles.delete')}</strong>
          <small className="muted">{why ?? t('adminRoles.deleteHint')}</small>
        </div>
        <button type="button" className="primary-button danger" disabled={Boolean(why)} onClick={() => setOpen(true)}>
          {t('adminRoles.delete')}
        </button>
      </div>
      {open && (
        <Dialog
          open
          onClose={() => setOpen(false)}
          title={t('adminRoles.deleteTitle', { name: role.name })}
          size="small"
          footer={
            <>
              <button type="button" className="secondary-button" onClick={() => setOpen(false)}>
                {t('common.cancel')}
              </button>
              <button
                type="button"
                className="primary-button danger"
                onClick={() =>
                  void apiSend('DELETE', adminApi.role(role.id))
                    .then(onDeleted)
                    .catch((caught: ApiError) => setError(caught.message))
                }
              >
                {t('adminRoles.delete')}
              </button>
            </>
          }
        >
          <div className="admin-danger">
            <p>{t('adminRoles.deleteHint')}</p>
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

const Editor = ({
  role,
  justSaved,
  onSaved,
  onBack,
}: {
  role: AdminRole
  justSaved: boolean
  onSaved: (role: AdminRole) => void
  onBack: () => void
}) => {
  const initial: Editing = { name: role.name, description: role.description, permissions: role.permissions }
  const [value, setValue] = useState(initial)
  const [saved, setSaved] = useState(justSaved)
  const [error, setError] = useState<string | null>(null)
  const changed = !same(value, initial)
  const set = (next: Partial<Editing>) => {
    setValue({ ...value, ...next })
    setSaved(false)
  }
  const save = () =>
    apiSend<{ role: AdminRole }>('PATCH', adminApi.role(role.id), { ...value, name: value.name.trim() })
      .then((answer) => {
        setError(null)
        setSaved(true)
        onSaved(answer.role)
      })
      .catch((caught: ApiError) => setError(caught.message))

  return (
    <>
      <header className="me-header">
        <span className="me-avatar admin-role-avatar" aria-hidden="true">
          <Icon name={role.locked ? 'shield' : 'users'} size={28} />
        </span>
        <div className="me-title">
          <h1>
            {roleName(role.id, role.name)}
            {role.built_in && <span className="account-badge outline">{t('adminRoles.builtIn')}</span>}
          </h1>
          <p className="muted">
            <code>{role.id}</code> · {t('adminRoles.userCount', { count: role.users })}
          </p>
        </div>
      </header>

      {role.locked && <p className="hint admin-role-locked">{t('adminRoles.lockedHint')}</p>}

      {!role.locked && (
        <section className="admin-card">
          <header>
            <h2>{t('adminRoles.details')}</h2>
          </header>
          <div className="admin-user-fields">
            <label className="admin-confirm">
              <span>{t('profile.name')}</span>
              <input className="admin-input" value={value.name} maxLength={60} onChange={(event) => set({ name: event.target.value })} />
            </label>
            <label className="admin-confirm">
              <span>{t('adminRoles.description')}</span>
              <textarea
                className="admin-input"
                value={value.description}
                maxLength={300}
                rows={2}
                onChange={(event) => set({ description: event.target.value })}
              />
            </label>
          </div>
        </section>
      )}

      <section className="admin-card">
        <header>
          <h2>{t('adminRoles.app')}</h2>
        </header>
        <p className="muted">{t('adminRoles.appHint')}</p>
        <NetworkPermissions value={value.permissions} locked={role.locked} onChange={(permissions) => set({ permissions })} />
        <PermissionList group="app" value={value.permissions} locked={role.locked} onChange={(permissions) => set({ permissions })} />
      </section>

      <section className="admin-card">
        <header>
          <h2>{t('adminRoles.administration')}</h2>
        </header>
        <p className="muted">{t('adminRoles.administrationHint')}</p>
        <PermissionList group="admin" value={value.permissions} locked={role.locked} onChange={(permissions) => set({ permissions })} />
      </section>

      {!role.locked && (
        <div className="role-save">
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
            <button type="button" className="primary-button" disabled={!changed || !value.name.trim()} onClick={() => void save()}>
              {t('collectPage.save')}
            </button>
          </div>
        </div>
      )}

      {!role.locked && <DeleteRole role={role} onDeleted={onBack} />}
    </>
  )
}

// One role's page: its name and description, and what it allows, by groups.
export const RoleDetail = ({
  id,
  roles,
  onChanged,
  onBack,
}: {
  id: string
  roles: AdminRole[]
  onChanged: () => void
  onBack: () => void
}) => {
  const role = roles.find((each) => each.id === id)
  // The version just saved: the page is drawn again with it, still saying so.
  const [savedVersion, setSavedVersion] = useState<string | null>(null)
  return (
    <div className="admin-user">
      <button type="button" className="link-button admin-back" onClick={onBack}>
        <Icon name="back" size={14} /> {t('adminRoles.all')}
      </button>
      {role ? (
        <Editor
          key={role.updated_at}
          role={role}
          justSaved={savedVersion === role.updated_at}
          onSaved={(updated) => {
            setSavedVersion(updated.updated_at)
            onChanged()
          }}
          onBack={onBack}
        />
      ) : (
        <NotFound />
      )}
    </div>
  )
}
