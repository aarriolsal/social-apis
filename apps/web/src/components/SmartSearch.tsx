import { useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useAllLibrary } from '../lib/library'
import type { SearchSource, Suggestion, SuggestionGroup } from '../lib/search'
import { Avatar, VerifiedBadge } from './Avatar'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

const DEBOUNCE_MS = 250
// Searches listed when the box is empty.
const RECENT = 5
const HISTORY_PATH = '/perfil?tab=history'
const NO_HISTORY: string[] = []

const KIND_LABEL: Record<Suggestion['kind'], string> = {
  profile: t('smartSearch.profile'),
  tag: t('smartSearch.tag'),
  post: t('smartSearch.post'),
  search: t('smartSearch.search'),
}

const SuggestionIcon = ({ suggestion }: { suggestion: Suggestion }) => {
  if (suggestion.kind === 'profile' || suggestion.image) return <Avatar src={suggestion.image} name={suggestion.label} size={32} />
  return <span className="suggestion-icon">{suggestion.kind === 'tag' ? '#' : <Icon name="search" size={16} />}</span>
}

// Search box with live suggestions, optionally grouped (combobox pattern:
// arrows to move, Enter to open, Esc to close).
export const SmartSearch = ({
  source,
  size = 'normal',
  autoFocus = false,
}: {
  source: SearchSource
  size?: 'normal' | 'large'
  autoFocus?: boolean
}) => {
  const navigate = useNavigate()
  const location = useLocation()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  // On a results page, what was searched stays in the box (clicking it again brings its
  // suggestions back); elsewhere it starts empty.
  const searched = new URLSearchParams(location.search).get('q') ?? ''
  const [value, setValue] = useState(searched)
  const [shownFor, setShownFor] = useState(location.key)
  if (shownFor !== location.key) {
    setShownFor(location.key)
    setValue(searched)
  }
  const [groups, setGroups] = useState<SuggestionGroup[]>([])
  const [loading, setLoading] = useState(false)
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)

  // Empty, the box lists the last searches made in it (of its networks), newest first.
  const history = useAllLibrary(source.history ?? NO_HISTORY, 'history')
  const recent = useMemo(() => {
    const seen = new Set<string>()
    const items: Suggestion[] = []
    for (const item of history) {
      if (item.kind !== 'search' || seen.has(item.path) || items.length >= RECENT) continue
      seen.add(item.path)
      items.push({
        id: `recent:${item.path}`,
        kind: 'search',
        label: item.key,
        sublabel: item.sublabel ?? source.historyLabel?.(item.network),
        path: item.path,
      })
    }
    return items
  }, [history, source])
  const empty = !value.trim()
  const listed = empty ? (recent.length ? [{ items: recent }] : []) : groups

  // Keyboard navigation goes through all groups as one list.
  const flat = listed.flatMap((group) => group.items)

  useEffect(() => {
    const query = value.trim()
    const controller = new AbortController()
    const timer = setTimeout(() => {
      if (!query) {
        setGroups([])
        setLoading(false)
        return
      }
      setLoading(true)
      const show = (result: SuggestionGroup[]) => {
        if (!controller.signal.aborted) setGroups(result.filter((group) => group.items.length > 0))
      }
      setActive(-1)
      source
        .suggest(query, controller.signal, show)
        .then(show)
        .catch(() => {
          if (!controller.signal.aborted) setGroups([])
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false)
        })
    }, DEBOUNCE_MS)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [source, value])

  const go = (path: string) => {
    setOpen(false)
    inputRef.current?.blur()
    void navigate(path)
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const target = flat[active]?.path ?? source.resolve(value)
    if (target) go(target)
  }

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && flat.length) {
      event.preventDefault()
      setOpen(true)
      setActive((index) => (index + 1) % flat.length)
    } else if (event.key === 'ArrowUp' && flat.length) {
      event.preventDefault()
      setActive((index) => (index <= 0 ? flat.length - 1 : index - 1))
    } else if (event.key === 'Escape') {
      setOpen(false)
      setActive(-1)
    }
  }

  const showList = open && (empty ? Boolean(source.history) : flat.length > 0 || loading)
  // Position of each group's first item in `flat`.
  const offsets = listed.map((_, groupIndex) => listed.slice(0, groupIndex).reduce((count, group) => count + group.items.length, 0))

  return (
    <form className={`search-box ${size}`} onSubmit={submit} role="search">
      <Icon name="search" size={size === 'large' ? 20 : 18} />
      <input
        ref={inputRef}
        value={value}
        autoFocus={autoFocus}
        onChange={(event) => {
          setValue(event.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        // Delay so a click on a suggestion lands before the list closes.
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={onKeyDown}
        placeholder={source.placeholder}
        aria-label={t('common.search')}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
      />
      {loading && <span className="search-spinner" aria-hidden="true" />}
      {showList && (
        <div className="suggestions" id={listId} role="listbox">
          {empty && (
            <div className="suggestions-head">
              <p className="suggestion-group">{t('smartSearch.recent')}</p>
              <Link to={HISTORY_PATH} onMouseDown={(event) => event.preventDefault()} onClick={() => go(HISTORY_PATH)}>
                {t('smartSearch.history')}
              </Link>
            </div>
          )}
          {listed.map((group, groupIndex) => (
            <div key={group.title ?? groupIndex} role="group" aria-label={group.title}>
              {group.title && <p className="suggestion-group">{group.title}</p>}
              {group.items.map((suggestion, position) => {
                const itemIndex = offsets[groupIndex] + position
                return (
                  <div
                    key={suggestion.id}
                    id={`${listId}-${itemIndex}`}
                    role="option"
                    aria-selected={itemIndex === active}
                    className={itemIndex === active ? 'suggestion active' : 'suggestion'}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => go(suggestion.path)}
                    onMouseEnter={() => setActive(itemIndex)}
                  >
                    <SuggestionIcon suggestion={suggestion} />
                    <span className="suggestion-text">
                      <span className="suggestion-label">
                        {suggestion.label}
                        {suggestion.verified && <VerifiedBadge />}
                      </span>
                      {suggestion.sublabel && <span className="muted">{suggestion.sublabel}</span>}
                    </span>
                    <small className="suggestion-kind">{KIND_LABEL[suggestion.kind]}</small>
                  </div>
                )
              })}
            </div>
          ))}
          {!empty && loading && !flat.length && <p className="suggestion muted">{t('smartSearch.searching')}</p>}
          {empty && !recent.length && <p className="suggestion muted">{t('smartSearch.noneYet')}</p>}
        </div>
      )}
    </form>
  )
}
