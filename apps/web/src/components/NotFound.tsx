import { Link } from 'react-router'
import { t } from '../lib/i18n'

export const NotFound = () => (
  <section className="home">
    <h1>{t('notFound.title')}</h1>
    <p className="muted">
      <Link to="/">{t('notFound.home')}</Link>
    </p>
  </section>
)
