import { JsonLinks } from '../components/JsonLinks'
import { Icon } from '../components/Icons'
import { Tabs } from '../components/Tabs'
import { useState } from 'react'
import { ADMIN_PATH, adminApi } from '../lib/admin'
import { invalidate } from '../lib/api'
import { t } from '../lib/i18n'
import { useTab, type Tab } from '../lib/useTab'
import { isAdmin, useCurrentUser } from '../lib/user'
import { AuditTab } from './AdminAudit'
import { CollectionTab } from './AdminCollection'
import { DatabaseTab } from './AdminDatabase'
import { NetworksTab } from './AdminNetworks'
import { OverviewTab } from './AdminOverview'
import { UsersTab } from './AdminUsers'

export type AdminTab = 'overview' | 'networks' | 'collection' | 'database' | 'users' | 'audit'

const TABS: Tab<AdminTab>[] = [
  { id: 'overview', label: t('admin.overview') },
  { id: 'networks', label: t('admin.networks') },
  { id: 'collection', label: t('admin.collection') },
  { id: 'database', label: t('admin.database') },
  { id: 'users', label: t('admin.users') },
  { id: 'audit', label: t('admin.audit') },
]

// «Administración»: managing the whole app, only for administrators (the server checks it
// too: /api/admin answers 403 to anyone else).
export const AdminPage = () => {
  const user = useCurrentUser()
  // Always fresh on opening it (answers are otherwise kept for the session), before the tabs ask.
  useState(() => invalidate(ADMIN_PATH))
  const [tab, setTab] = useTab(TABS)
  const open = (next: AdminTab) => {
    if (TABS.some((item) => item.id === next)) setTab(next)
  }

  if (!isAdmin(user))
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
        {tab === 'audit' && <AuditTab />}
      </div>
      <JsonLinks paths={[adminApi.overview(), adminApi.networks(), adminApi.database(), adminApi.users(), adminApi.audit()]} />
    </div>
  )
}
