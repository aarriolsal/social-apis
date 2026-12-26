import { useEffect, useState } from 'react'
import { Empty, ErrorState, Loading } from '../components/States'
import { adminApi, type AuditEntry } from '../lib/admin'
import { apiGet, type ApiError } from '../lib/api'
import { formatDate, formatRelative } from '../lib/format'
import { t, textOf } from '../lib/i18n'

// What an entry did, in words (an action without words yet shows its code).
const actionText = (action: string) => {
  const key = `admin.actions.${action}`
  const text = textOf(key)
  return text === key ? action : text
}

// «Auditoría»: what the administrators did, newest first, 50 at a time.
export const AuditTab = () => {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [more, setMore] = useState(false)
  const [error, setError] = useState<ApiError | null>(null)

  const load = (before?: number) =>
    apiGet<{ entries: AuditEntry[] }>(adminApi.audit(before))
      .then((answer) => {
        setEntries((current) => [...(before ? (current ?? []) : []), ...answer.entries])
        setMore(answer.entries.length === 50)
      })
      .catch((caught: ApiError) => setError(caught))

  useEffect(() => {
    void load()
  }, [])

  if (error) return <ErrorState status={error.status} message={error.message} />
  if (!entries) return <Loading rows={3} />
  if (!entries.length) return <Empty>{t('admin.noAudit')}</Empty>
  return (
    <>
      <ol className="admin-audit">
        {entries.map((entry) => (
          <li key={entry.id}>
            <span className={`account-badge ${entry.ok ? 'ok' : 'danger'}`}>{entry.ok ? t('admin.done') : t('admin.failed')}</span>
            <span className="admin-audit-what">
              <strong>{actionText(entry.action)}</strong>
              {entry.target && <code>{entry.target}</code>}
            </span>
            <span className="muted">@{entry.username}</span>
            <time dateTime={entry.at} title={formatDate(entry.at)}>
              {formatRelative(entry.at)}
            </time>
          </li>
        ))}
      </ol>
      {more && (
        <button type="button" className="secondary-button admin-more" onClick={() => void load(entries.at(-1)?.id)}>
          {t('admin.more')}
        </button>
      )}
    </>
  )
}
