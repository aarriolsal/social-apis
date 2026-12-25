import { Link } from 'react-router'
import { t } from '../lib/i18n'

// `title`: what to say instead of «not found» (a network turned off, for instance).
export const NotFound = ({ title }: { title?: string }) => (
  <section className="home">
    <h1>{title ?? t('notFound.title')}</h1>
    <p className="muted">
      <Link to="/">{t('notFound.home')}</Link>
    </p>
  </section>
)
