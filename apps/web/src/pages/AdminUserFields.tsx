// The fields of a user that the administration edits (name, username, role), shared by the
// list of users and a user's page.
import { adminApi, type AdminRole, type UserInput } from '../lib/admin'
import { useApi } from '../lib/api'
import { t } from '../lib/i18n'
import type { Role } from '../lib/me'
import { roleName } from '../lib/user'

// The roles there are (Administración → Roles), to give one and to show their names.
const useRoles = () => {
  const roles = useApi<{ roles: AdminRole[] }>(adminApi.roles())
  return roles.status === 'success' ? roles.data.roles : []
}

// A user's role's name, as the roles' list says it.
export const RoleName = ({ id }: { id: Role }) => {
  const role = useRoles().find((each) => each.id === id)
  return <>{roleName(id, role?.name)}</>
}

// The role to give: one of the roles there are, with what it's for.
const RoleChoice = ({ value, onChange }: { value: Role; onChange: (role: Role) => void }) => {
  const roles = useRoles()
  const chosen = roles.find((role) => role.id === value)
  return (
    <>
      <select className="admin-input" value={value} onChange={(event) => onChange(event.target.value)} aria-label={t('profile.role')}>
        {!chosen && <option value={value}>{roleName(value)}</option>}
        {roles.map((role) => (
          <option key={role.id} value={role.id}>
            {roleName(role.id, role.name)}
          </option>
        ))}
      </select>
      {chosen && (
        <small className="muted">
          {chosen.description ||
            (chosen.locked ? t('adminRoles.lockedHint') : t('adminRoles.permissionCount', { count: chosen.permissions.length }))}
        </small>
      )}
    </>
  )
}

// The fields of a user (creating one, or changing theirs).
export const UserFields = ({ value, onChange }: { value: UserInput; onChange: (value: UserInput) => void }) => (
  <div className="admin-user-fields">
    <label className="admin-confirm">
      <span>{t('profile.name')}</span>
      <input
        className="admin-input"
        value={value.name}
        maxLength={80}
        onChange={(event) => onChange({ ...value, name: event.target.value })}
      />
    </label>
    <label className="admin-confirm">
      <span>{t('profile.username')}</span>
      <span className="admin-username">
        <span aria-hidden="true">@</span>
        <input
          className="admin-input"
          value={value.username}
          maxLength={32}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => onChange({ ...value, username: event.target.value.trim() })}
        />
      </span>
      <small className="muted">{t('adminUsers.usernameHint')}</small>
    </label>
    <label className="admin-confirm">
      <span>{t('profile.role')}</span>
      <RoleChoice value={value.role} onChange={(role) => onChange({ ...value, role })} />
    </label>
  </div>
)
