import { useState } from 'react'
import { CopyButton } from '../components/CopyButton'
import { Icon } from '../components/Icons'
import { JsonView } from '../components/JsonView'
import type { RawAnswer } from '../lib/api'
import { formatBytes, SNIPPETS, snippet, STATUS_TEXT, type Snippet } from '../lib/explorer'
import { t } from '../lib/i18n'

type View = 'body' | Snippet

// The answer, or how to ask for it from code (curl, JavaScript, Python).
const ViewTabs = ({ view, onView }: { view: View; onView: (view: View) => void }) => (
  <div className="explorer-tabs" role="tablist" aria-label={t('explorer.view')}>
    {[{ id: 'body' as const, label: t('explorer.response') }, ...SNIPPETS].map((item) => (
      <button
        key={item.id}
        type="button"
        role="tab"
        aria-selected={view === item.id}
        className={view === item.id ? 'active' : undefined}
        onClick={() => onView(item.id)}
      >
        {item.label}
      </button>
    ))}
  </div>
)

// The status in words, how long it took and how big it was.
const ResultMeta = ({ result }: { result: RawAnswer }) => {
  const ok = result.status >= 200 && result.status < 300
  return (
    <span className="explorer-result-meta">
      <span className={ok ? 'status ok' : 'status error'}>
        {result.status || ''} {STATUS_TEXT[result.status] ?? (ok ? t('explorer.ok') : t('explorer.error'))}
      </span>
      <span className="muted">
        {result.ms} ms · {formatBytes(result.bytes)}
      </span>
    </span>
  )
}

const ResultBody = ({ result }: { result: RawAnswer | null }) => {
  if (!result)
    return (
      <div className="explorer-empty">
        <Icon name="play" size={22} />
        <p>
          {t('explorer.emptyBefore')}
          <strong>{t('explorer.send')}</strong>
          {t('explorer.emptyAfter')}
        </p>
      </div>
    )
  if (result.text != null) return <JsonView text={result.text} />
  return <p className="hint">{t('explorer.notJson', { type: result.type || t('explorer.binary') })}</p>
}

// What came back: the status in words, time and size; the JSON, or how to use it in code.
export const ExplorerResponse = ({ result, url }: { result: RawAnswer | null; url: string }) => {
  const [view, setView] = useState<View>('body')
  return (
    <section className="explorer-card explorer-response">
      <div className="explorer-card-head">
        <ViewTabs view={view} onView={setView} />
        {view === 'body' && result && <ResultMeta result={result} />}
        <span className="explorer-card-actions">
          {view === 'body' && result?.text != null && <CopyButton text={result.text} />}
          {view === 'body' && result && (
            <a href={result.url} target="_blank" rel="noreferrer" className="text-button">
              <Icon name="external" size={14} /> {t('explorer.open')}
            </a>
          )}
          {view !== 'body' && <CopyButton text={snippet(view, url)} />}
        </span>
      </div>
      {view === 'body' ? <ResultBody result={result} /> : <pre className="snippet">{snippet(view, url)}</pre>}
    </section>
  )
}
