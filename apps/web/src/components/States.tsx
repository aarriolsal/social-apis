import type { ReactNode } from 'react'
import type { ApiState } from '../lib/api'
import { t } from '../lib/i18n'

export const Loading = ({ rows = 3 }: { rows?: number }) => (
  <div className="skeleton-list" aria-busy="true" aria-label={t('common.loading')}>
    {Array.from({ length: rows }, (_, index) => (
      <div key={index} className="skeleton-card">
        <div className="skeleton skeleton-avatar" />
        <div className="skeleton-lines">
          <div className="skeleton skeleton-line short" />
          <div className="skeleton skeleton-line" />
          <div className="skeleton skeleton-line" />
        </div>
      </div>
    ))}
  </div>
)

export const Empty = ({ children }: { children: ReactNode }) => <p className="empty">{children}</p>

export const ErrorState = ({ status, message }: { status: number; message: string }) => (
  <div className="error-state" role="alert">
    <strong>{status === 404 ? t('states.notFound') : t('states.failed')}</strong>
    <span>{status === 404 ? t('states.notFoundHint') : message}</span>
  </div>
)

// Renders the loading and error states of a request, and `children` once it has data.
export function Async<T>({
  state,
  children,
  rows,
  notFound,
}: {
  state: ApiState<T>
  children: (data: T) => ReactNode
  rows?: number
  // What to show instead of the generic message when the API answers 404.
  notFound?: ReactNode
}) {
  if (state.status === 'idle') return null
  if (state.status === 'loading') return <Loading rows={rows} />
  if (state.status === 'error') {
    if (state.error.status === 404 && notFound) return <>{notFound}</>
    return <ErrorState status={state.error.status} message={state.error.message} />
  }
  return <>{children(state.data)}</>
}
