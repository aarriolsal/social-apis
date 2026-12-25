import { useEffect, useRef, type ReactNode } from 'react'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

type DialogProps = {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
  size?: 'small' | 'large' | 'wide'
  // The body without padding or scroll of its own: for a layout that scrolls inside (tabs).
  flush?: boolean
}

// The app's own dialog (instead of the browser's alert/confirm): a native <dialog> opened as
// modal, so it gets the backdrop, the focus trap and Escape for free.
export const Dialog = ({ open, onClose, title, children, footer, size = 'large', flush = false }: DialogProps) => {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      className={`dialog ${size}`}
      aria-label={title}
      onClose={onClose}
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      // A press on the backdrop lands on the <dialog> itself, not on its contents.
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {open && (
        <div className="dialog-box">
          <header className="dialog-head">
            <h2>{title}</h2>
            <button type="button" className="dialog-close" onClick={onClose} aria-label={t('common.close')}>
              <Icon name="close" size={18} />
            </button>
          </header>
          {children && <div className={flush ? 'dialog-body flush' : 'dialog-body'}>{children}</div>}
          {footer && <footer className="dialog-foot">{footer}</footer>}
        </div>
      )}
    </dialog>
  )
}

type ConfirmProps = {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel: string
  danger?: boolean
  onConfirm: () => void
  onCancel: () => void
}

// A question with Cancel and a confirm button, in place of window.confirm.
export const ConfirmDialog = ({ open, title, children, confirmLabel, danger, onConfirm, onCancel }: ConfirmProps) => (
  <Dialog
    open={open}
    onClose={onCancel}
    title={title}
    size="small"
    footer={
      <>
        <button type="button" className="secondary-button" onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button
          type="button"
          className={danger ? 'primary-button danger' : 'primary-button'}
          autoFocus
          onClick={() => {
            onConfirm()
            onCancel()
          }}
        >
          {confirmLabel}
        </button>
      </>
    }
  >
    {children}
  </Dialog>
)
