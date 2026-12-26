// Deleting something from the database: what goes, the word to type when it's big, and a copy
// first unless unticked.
import { useState, type ReactNode } from 'react'
import { Checkbox } from '../components/Checkbox'
import { Dialog } from '../components/Dialog'
import type { ApiError } from '../lib/api'
import { t } from '../lib/i18n'

// What deletes something: says what goes, asks to type a word when it's big, and makes a copy
// first (unless unticked). `run` gets whether to skip the copy.
export type Danger = {
  title: string
  body: ReactNode
  // To type before it can go ahead (a table's or the database's name).
  word?: string
  label: string
  run: (withoutBackup: boolean) => Promise<unknown>
}

export const DangerDialog = ({
  danger,
  backups,
  onClose,
  onDone,
}: {
  danger: Danger
  backups: boolean
  onClose: () => void
  onDone: () => void
}) => {
  const [typed, setTyped] = useState('')
  const [backup, setBackup] = useState(backups)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const ready = !danger.word || typed === danger.word

  const go = () => {
    setPending(true)
    setError(null)
    danger
      .run(!backup)
      .then(() => {
        onDone()
        onClose()
      })
      .catch((caught: ApiError) => setError(caught.message))
      .finally(() => setPending(false))
  }

  return (
    <Dialog
      open
      onClose={pending ? () => undefined : onClose}
      title={danger.title}
      size="small"
      footer={
        <>
          <button type="button" className="secondary-button" disabled={pending} onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="button" className="primary-button danger" disabled={!ready || pending} onClick={go}>
            {pending ? (backup ? t('admin.db.backingUp') : t('admin.db.working')) : danger.label}
          </button>
        </>
      }
    >
      <div className="admin-danger">
        {danger.body}
        <Checkbox checked={backup} onChange={() => setBackup(!backup)}>
          {backups ? t('admin.db.backupFirst') : t('admin.db.noBackups')}
        </Checkbox>
        {!backup && backups && <p className="admin-error">{t('admin.db.withoutBackupWarning')}</p>}
        {danger.word && (
          <label className="admin-confirm">
            <span>{t('admin.db.typeToConfirm', { word: danger.word })}</span>
            <input
              className="admin-input"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          </label>
        )}
        {error && (
          <p className="admin-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  )
}
