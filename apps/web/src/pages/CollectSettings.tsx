import { useState, type FormEvent } from 'react'
import { Dialog } from '../components/Dialog'
import { Async } from '../components/States'
import { apiSend, useApi } from '../lib/api'
import { collectApi, INTERVALS, type JobSettings, type SettingsAnswer } from '../lib/collect'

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
        telegramIndexMax: draft.telegramIndexMax,
        telegramMinSubscribers: draft.telegramMinSubscribers,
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
        <h2 className="archive-block-title">Seguidos</h2>
        <div className="collect-setting">
          <span>Cada</span>
          <Interval label="Seguidos cada" value={draft.followMinutes} onChange={(followMinutes) => set({ followMinutes })} />
        </div>
      </section>
      <section className="profile-card">
        <h2 className="archive-block-title">Índice</h2>
        <div className="collect-setting">
          <span>Cada</span>
          <Interval label="Índice cada" value={draft.indexMinutes} onChange={(indexMinutes) => set({ indexMinutes })} />
        </div>
        <label className="collect-setting">
          <span>Canales como máximo</span>
          <input
            type="number"
            min={answer.limits.telegramIndexMax[0]}
            max={answer.limits.telegramIndexMax[1]}
            value={draft.telegramIndexMax}
            onChange={(event) => set({ telegramIndexMax: Number(event.target.value) })}
          />
        </label>
        <label className="collect-setting">
          <span>Suscriptores mínimos</span>
          <input
            type="number"
            min={answer.limits.telegramMinSubscribers[0]}
            max={answer.limits.telegramMinSubscribers[1]}
            step={100}
            value={draft.telegramMinSubscribers}
            onChange={(event) => set({ telegramMinSubscribers: Number(event.target.value) })}
          />
        </label>
      </section>
      <section className="profile-card">
        <h2 className="archive-block-title">Ritmo</h2>
        <label className="collect-setting">
          <span>Segundos entre peticiones a una red</span>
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
        {state === 'saved' && !changed && <span className="account-badge ok">Guardado</span>}
        <button type="button" className="secondary-button" disabled={!changed} onClick={() => set(answer.settings)}>
          Deshacer
        </button>
        <button type="submit" className="primary-button" disabled={!changed || state === 'saving'}>
          Guardar
        </button>
      </div>
    </form>
  )
}

// The collection's settings, in a dialog that closes once they are saved.
export const SettingsDialog = ({ round, onClose, onChange }: { round: number; onClose: () => void; onChange: () => void }) => {
  const answer = useApi<SettingsAnswer>(collectApi.settings(), round)
  return (
    <Dialog open onClose={onClose} title="Ajustes de la recolección">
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
