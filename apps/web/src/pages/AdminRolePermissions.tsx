// What a role allows, as its page shows it: the networks it may use, and each group of the
// app's permissions with what each one allows.
import { ALL_NETWORKS_PERMISSION, networkPermission, withImplied, type FixedPermission, type PermissionGroup } from '@social-apis/core'
import { Checkbox } from '../components/Checkbox'
import { NetworkMark } from '../components/NetworkMark'
import { Switch } from '../components/Switch'
import { t } from '../lib/i18n'
import { permissionLabel, permissionNote, permissionsOf, requiredBy } from '../lib/roles'
import { everyNetwork } from '../networks/registry'

// The networks a role may use: all of them (also those added later) or some.
export const NetworkPermissions = ({
  value,
  locked,
  onChange,
}: {
  value: string[]
  locked: boolean
  onChange: (value: string[]) => void
}) => {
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
        {/* Every network, also those turned off: a role may use them once they're on again. */}
        {everyNetwork().map((network) => {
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
export const PermissionList = ({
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
