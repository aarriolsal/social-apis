import { rawUrl } from '../lib/api'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

// Links to the endpoints behind a view, to inspect or copy the JSON.
export const JsonLinks = ({ paths }: { paths: string[] }) => (
  <details className="json-links">
    <summary>
      <Icon name="code" size={15} /> {t('jsonLinks.title')}
    </summary>
    <ul>
      {paths.map((path) => (
        <li key={path}>
          <a href={path} target="_blank" rel="noreferrer">
            <code>{path}</code>
          </a>
          <a href={rawUrl(path)} target="_blank" rel="noreferrer" className="muted">
            {t('jsonLinks.raw')}
          </a>
        </li>
      ))}
    </ul>
  </details>
)
