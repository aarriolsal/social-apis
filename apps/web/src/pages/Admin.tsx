import { JsonLinks } from '../components/JsonLinks'
import { Icon } from '../components/Icons'
import { Tabs } from '../components/Tabs'
import { useState } from 'react'
import type { Permission } from '@social-apis/core'
import { ADMIN_PATH, adminApi } from '../lib/admin'
import { invalidate } from '../lib/api'
import { t } from '../lib/i18n'
import { useTab, type Tab } from '../lib/useTab'
import { may, mayAdminister } from '../lib/access'
import { AuditTab } from './AdminAudit'
import { CollectionTab } from './AdminCollection'
import { DatabaseTab } from './AdminDatabase'
import { NetworksTab } from './AdminNetworks'
import { OverviewTab } from './AdminOverview'
import { RolesTab } from './AdminRoles'
import { UsersTab } from './AdminUsers'

export type AdminTab = 'overview' | 'networks' | 'collection' | 'database' | 'users' | 'roles' | 'audit'

// Each tab with the permission that opens it: a role sees only its own.
const ALL_TABS: (Tab<AdminTab> & { permission: Permission })[] = [
  { id: 'overview', label: t('admin.overview'), permission: 'admin.overview' },
  { id: 'networks', label: t('admin.networks'), permission: 'admin.networks' },
  { id: 'collection', label: t('admin.collection'), permission: 'admin.collection' },
  { id: 'database', label: t('admin.database'), permission: 'admin.database' },
  { id: 'users', label: t('admin.users'), permission: 'admin.users' },
  { id: 'roles', label: t('admin.roles'), permission: 'admin.roles' },
  { id: 'audit', label: t('admin.audit'), permission: 'admin.audit' },
]
const TABS: Tab<AdminTab>[] = ALL_TABS.filter((tab) => may(tab.permission)).map(({ id, label }) => ({ id, label }))

// «Administración»: managing the whole app, each part for the roles allowed to (the server
// checks it too: /api/admin answers 403 to anyone else).
export const AdminPage = () => {
  // Always fresh on opening it (answers are otherwise kept for the session), before the tabs ask.
  useState(() => invalidate(ADMIN_PATH))
  const [tab, setTab] = useTab(TABS.length ? TABS : [{ id: 'overview', label: '' }])
  const open = (next: AdminTab) => {
    if (TABS.some((item) => item.id === next)) setTab(next)
  }

  if (!mayAdminister() || !TABS.length)
    return (
      <div className="error-state" role="alert">
        <strong>{t('admin.forbidden')}</strong>
        <span>{t('admin.forbiddenHint')}</span>
      </div>
    )

  return (
    <div className="profile-page admin-page wide">
      <header className="archive-hero">
        <h1 className="admin-title">
          <Icon name="shield" size={26} /> {t('admin.title')}
        </h1>
        <p className="muted">{t('admin.intro')}</p>
      </header>

      <Tabs tabs={TABS} current={tab} onSelect={setTab} />

      <div className="profile-tab">
        {tab === 'overview' && <OverviewTab onOpen={open} available={TABS.map((item) => item.id)} />}
        {tab === 'networks' && <NetworksTab />}
        {tab === 'collection' && <CollectionTab />}
        {tab === 'database' && <DatabaseTab />}
        {tab === 'users' && <UsersTab />}
        {tab === 'roles' && <RolesTab />}
        {tab === 'audit' && <AuditTab />}
      </div>
      <JsonLinks
        paths={[adminApi.overview(), adminApi.networks(), adminApi.database(), adminApi.users(), adminApi.roles(), adminApi.audit()]}
      />
    </div>
  )
}
