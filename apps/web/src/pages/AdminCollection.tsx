import { useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icons'
import { apiSend, invalidate, useApi, type ApiError } from '../lib/api'
import { collectApi, JOBS_PATH, type SettingsAnswer } from '../lib/collect'
import { t } from '../lib/i18n'
import { CollectionSettings } from './CollectSettings'

// «Recolección»: whether it runs, pausing it, and its settings (how often, how much, the pace
// with each network, never faster than JOBS_PACE_MS).
export const CollectionTab = () => {
  const [round, setRound] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const answer = useApi<SettingsAnswer>(collectApi.settings(), round)
  const settings = answer.status === 'success' ? answer.data.settings : null
  const reload = () => {
    invalidate(JOBS_PATH)
    setRound((value) => value + 1)
  }
  const togglePause = () => {
    if (!settings) return
    apiSend('PUT', collectApi.settings(), { paused: !settings.paused })
      .then(() => setError(null))
      .catch((caught: ApiError) => setError(caught.message))
      .finally(reload)
  }
  const tone = !settings ? null : !settings.enabled ? 'outline' : settings.paused ? 'warn' : 'ok'

  return (
    <div className="admin-collection">
      <section className="admin-card admin-collection-state">
        <header>
          <h2>{t('admin.collectionState')}</h2>
          <Link to="/recoleccion" className="link-button">
            {t('admin.openCollection')}
          </Link>
        </header>
        {settings && (
          <div className="admin-collection-row">
            <span className={`account-badge ${tone}`}>
              {!settings.enabled ? t('collectPage.off') : settings.paused ? t('collectPage.paused') : t('collectPage.active')}
            </span>
            <span className="muted">{!settings.enabled ? t('admin.collectionOffHint') : t('admin.collectionHint')}</span>
            {settings.enabled && (
              <button type="button" className="secondary-button" onClick={togglePause}>
                <Icon name={settings.paused ? 'play' : 'pause'} size={16} />{' '}
                {settings.paused ? t('collectPage.resume') : t('collectPage.pause')}
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
      </section>
      <CollectionSettings onChange={reload} />
    </div>
  )
}
