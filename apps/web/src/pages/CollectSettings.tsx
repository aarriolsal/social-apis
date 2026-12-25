import { useState, type FormEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { Async } from '../components/States'
import { apiSend, useApi } from '../lib/api'
import { collectApi, INTERVALS, type JobSettings, type SettingsAnswer } from '../lib/collect'
import { t } from '../lib/i18n'

type Editable = Omit<JobSettings, 'enabled' | 'paused'>

const Interval = ({ value, onChange, label }: { value: number; onChange: (minutes: number) => void; label: string }) => (
  <div className="segmented" role="tablist" aria-label={label}>
    {INTERVALS.map((item) => (
      <button
        key={item.minutes}
        type="button"
        role="tab"
        aria-selected={value === item.minutes}
        className={value === item.minutes ? 'active' : undefined}
        onClick={() => onChange(item.minutes)}
      >
        {item.label}
      </button>
    ))}
  </div>
)

const SettingsForm = ({ answer, onSaved }: { answer: SettingsAnswer; onSaved: () => void }) => {
  const [draft, setDraft] = useState<Editable>(answer.settings)
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle')
  const [error, setError] = useState<string | null>(null)
  const set = (change: Partial<Editable>) => {
    setDraft({ ...draft, ...change })
    setState('idle')
  }
  const changed = (Object.keys(draft) as (keyof Editable)[]).some((key) => draft[key] !== answer.settings[key])
  const [minPace, maxPace] = answer.limits.paceMs

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setState('saving')
    setError(null)
    try {
      await apiSend('PUT', collectApi.settings(), {
        followMinutes: draft.followMinutes,
        indexMinutes: draft.indexMinutes,
        indexMax: draft.indexMax,
        indexMinSize: draft.indexMinSize,
        paceMs: draft.paceMs,
      })
      setState('saved')
      onSaved()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
      setState('idle')
    }
  }

  return (
    <form className="collect-settings" onSubmit={(event) => void submit(event)}>
      <section className="profile-card">
        <h2 className="archive-block-title">{t('collectPage.followed')}</h2>
        <div className="collect-setting">
          <span>{t('collectPage.every')}</span>
          <Interval
            label={t('collectPage.followedEvery')}
            value={draft.followMinutes}
            onChange={(followMinutes) => set({ followMinutes })}
          />
        </div>
      </section>
      <section className="profile-card">
        <h2 className="archive-block-title">{t('collectPage.index')}</h2>
        <div className="collect-setting">
          <span>{t('collectPage.every')}</span>
          <Interval label={t('collectPage.indexEvery')} value={draft.indexMinutes} onChange={(indexMinutes) => set({ indexMinutes })} />
        </div>
        <label className="collect-setting">
          <span>{t('collectPage.maxItems')}</span>
          <input
            type="number"
            min={answer.limits.indexMax[0]}
            max={answer.limits.indexMax[1]}
            value={draft.indexMax}
            onChange={(event) => set({ indexMax: Number(event.target.value) })}
          />
        </label>
        <label className="collect-setting">
          <span>{t('collectPage.minSize')}</span>
          <input
            type="number"
            min={answer.limits.indexMinSize[0]}
            max={answer.limits.indexMinSize[1]}
            step={100}
            value={draft.indexMinSize}
            onChange={(event) => set({ indexMinSize: Number(event.target.value) })}
          />
        </label>
      </section>
      <section className="profile-card">
        <h2 className="archive-block-title">{t('collectPage.pace')}</h2>
        <label className="collect-setting">
          <span>{t('collectPage.paceSeconds')}</span>
          <input
            type="number"
            min={minPace / 1000}
            max={maxPace / 1000}
            step={0.5}
            value={draft.paceMs / 1000}
            onChange={(event) => set({ paceMs: Math.round(Number(event.target.value) * 1000) })}
          />
        </label>
      </section>
      <div className="collect-settings-foot">
        {error && <span className="error-text">{error}</span>}
        {state === 'saved' && !changed && <span className="account-badge ok">{t('collectPage.saved')}</span>}
        <button type="button" className="secondary-button" disabled={!changed} onClick={() => set(answer.settings)}>
          {t('collectPage.undo')}
        </button>
        <button type="submit" className="primary-button" disabled={!changed || state === 'saving'}>
          {t('collectPage.save')}
        </button>
      </div>
    </form>
  )
}

// The collection's settings, in a dialog that closes once they are saved.
export const SettingsDialog = ({ round, onClose, onChange }: { round: number; onClose: () => void; onChange: () => void }) => {
  const answer = useApi<SettingsAnswer>(collectApi.settings(), round)
  return (
    <Dialog open onClose={onClose} title={t('collectPage.settingsTitle')}>
      <Async state={answer}>
        {(data) => (
          <SettingsForm
            answer={data}
            onSaved={() => {
              onChange()
              onClose()
            }}
          />
        )}
      </Async>
    </Dialog>
  )
}
