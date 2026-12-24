import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { NetworkMark } from '../components/NetworkMark'
import { Async } from '../components/States'
import { useAccounts } from '../lib/accounts'
import { apiSend, useApi } from '../lib/api'
import { collectApi, formatInterval, INTERVALS, topicPath, topicTag, type Topic, type Topics } from '../lib/collect'
import { formatCount, formatRelative } from '../lib/format'
import { networkById } from '../networks'

// A topic, new (`topic` null) or changed: what to search, in which networks and how often.
// Networks whose search needs their account can't be chosen without it, and even with it
// are only used when chosen by hand: nothing runs on the account on its own.
export const TopicDialog = ({
  topic,
  networks,
  onClose,
  onSaved,
}: {
  topic: Topic | null
  networks: Topics['networks']
  onClose: () => void
  onSaved: (topic: Topic) => void
}) => {
  const accounts = useAccounts()
  const connected = (network: string) => Boolean(accounts?.some((account) => account.network === network && account.status === 'ok'))
  const [query, setQuery] = useState(topic?.query ?? '')
  const [chosen, setChosen] = useState<string[]>(
    topic ? topic.targets.map((target) => target.network) : networks.filter((item) => !item.account).map((item) => item.network),
  )
  const [interval, setInterval] = useState(topic?.interval_minutes ?? 180)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  const toggle = (network: string) => setChosen(chosen.includes(network) ? chosen.filter((id) => id !== network) : [...chosen, network])

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const saved = await apiSend<{ topic: Topic }>('PUT', collectApi.topics(), { query, networks: chosen, interval })
      onSaved(saved.topic)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : String(caught))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={topic ? `Editar «${topic.query}»` : 'Nuevo tema'}
      footer={
        <>
          <button type="button" className="secondary-button" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="topic-form" className="primary-button" disabled={saving || !query.trim() || !chosen.length}>
            {topic ? 'Guardar' : 'Crear'}
          </button>
        </>
      }
    >
      <form id="topic-form" className="filter-dialog" onSubmit={(event) => void submit(event)}>
        <section className="filter-panel-section collect-fields">
          <label className="collect-field">
            <span>Qué buscar</span>
            <input
              value={query}
              placeholder="Palabras, «frase exacta» o #tag"
              required
              maxLength={100}
              // The query names the topic: changing it is another topic.
              disabled={Boolean(topic)}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </section>
        <section className="filter-panel-section">
          <h3>Dónde</h3>
          <div className="filter-options">
            {networks.map((item) => {
              const network = networkById(item.network)
              const blocked = item.account && !connected(item.network)
              return (
                <button
                  key={item.network}
                  type="button"
                  className={chosen.includes(item.network) ? 'filter-option active' : 'filter-option'}
                  aria-pressed={chosen.includes(item.network)}
                  disabled={blocked}
                  title={blocked ? `Su búsqueda necesita tu cuenta de ${network?.name ?? item.network}` : undefined}
                  onClick={() => toggle(item.network)}
                >
                  {network && <NetworkMark network={network} size={16} />} {network?.name ?? item.network}
                  {item.account && <small className="muted">con tu cuenta</small>}
                </button>
              )
            })}
          </div>
          {networks.some((item) => item.account) && (
            <p className="muted filter-tabs-note">
              Las marcadas «con tu cuenta» buscan con la sesión que conectaste, cada vez que toque: elígelas solo si quieres.
              {networks.some((item) => item.account && !connected(item.network)) && (
                <>
                  {' '}
                  Sin ella no se pueden elegir: <Link to="/perfil?tab=accounts">conéctala</Link>.
                </>
              )}
            </p>
          )}
        </section>
        <section className="filter-panel-section">
          <h3>Cada</h3>
          <div className="segmented" role="tablist" aria-label="Cada">
            {INTERVALS.map((item) => (
              <button
                key={item.minutes}
                type="button"
                role="tab"
                aria-selected={interval === item.minutes}
                className={interval === item.minutes ? 'active' : undefined}
                onClick={() => setInterval(item.minutes)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </section>
        {error && <p className="error-text">{error}</p>}
      </form>
    </Dialog>
  )
}

// A topic in the list: its networks, how often, when it last ran and what it brought.
const TopicCard = ({ topic }: { topic: Topic }) => {
  const tag = topicTag(topic)
  const lastOk = topic.targets
    .map((target) => target.last_ok)
    .filter(Boolean)
    .sort()
    .at(-1)
  const brought = topic.targets.reduce((sum, target) => sum + (target.last_posts ?? 0), 0)
  return (
    <li className={tag.label === 'En pausa' ? 'collect-card paused' : 'collect-card'}>
      <Link to={topicPath(topic.query)} className="collect-card-link">
        <div className="collect-card-head">
          <strong className="collect-topic-name">{topic.query}</strong>
          <span className={`account-badge ${tag.tone}`}>{tag.label}</span>
        </div>
        <span className="collect-topic-networks">
          {topic.targets.map((target) => {
            const network = networkById(target.network)
            return network ? <NetworkMark key={target.network} network={network} size={18} /> : null
          })}
        </span>
        <dl className="collect-card-facts">
          <div>
            <dt>Cada</dt>
            <dd>{formatInterval(topic.interval_minutes)}</dd>
          </div>
          <div>
            <dt>Última</dt>
            <dd>{lastOk ? formatRelative(lastOk) : '—'}</dd>
          </div>
          <div>
            <dt>Trajo</dt>
            <dd>{formatCount(brought)}</dd>
          </div>
        </dl>
      </Link>
    </li>
  )
}

// The topics, and the button to add one.
export const TopicsTab = ({ round, onChange }: { round: number; onChange: () => void }) => {
  const topics = useApi<Topics>(collectApi.topics(), round)
  const [creating, setCreating] = useState(false)

  return (
    <>
      <div className="collect-toolbar">
        <p className="muted">Lo que se busca cada cierto tiempo en varias redes a la vez; cada tema tiene su página con lo encontrado.</p>
        <button type="button" className="primary-button" onClick={() => setCreating(true)} disabled={topics.status !== 'success'}>
          <Icon name="plus" size={16} /> Nuevo tema
        </button>
      </div>
      <Async state={topics} rows={3}>
        {(data) =>
          data.topics.length ? (
            <ul className="collect-cards">
              {data.topics.map((topic) => (
                <TopicCard key={topic.query} topic={topic} />
              ))}
            </ul>
          ) : (
            <button type="button" className="archive-empty collect-empty" onClick={() => setCreating(true)}>
              <Icon name="plus" size={28} />
              <span>Crea un tema: una palabra, una frase o un #tag que seguir en todas las redes.</span>
            </button>
          )
        }
      </Async>
      {creating && topics.status === 'success' && (
        <TopicDialog topic={null} networks={topics.data.networks} onClose={() => setCreating(false)} onSaved={onChange} />
      )}
    </>
  )
}
