import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { useRecentSearches, useSuggestions } from '../lib/useSuggestions'
import type { SearchSource, Suggestion, SuggestionGroup } from '../lib/search'
import { Avatar, VerifiedBadge } from './Avatar'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

const HISTORY_PATH = '/perfil?tab=history'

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

const Option = ({
  suggestion,
  id,
  active,
  onChoose,
  onHover,
}: {
  suggestion: Suggestion
  id: string
  active: boolean
  onChoose: () => void
  onHover: () => void
}) => (
  <div
    id={id}
    role="option"
    aria-selected={active}
    className={active ? 'suggestion active' : 'suggestion'}
    onMouseDown={(event) => event.preventDefault()}
    onClick={onChoose}
    onMouseEnter={onHover}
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

// The list under the box: the last searches (with a link to the history) while empty, else
// the suggestions by group. `active`: the one the keyboard is on, counted across groups.
const SuggestionList = ({
  listId,
  listed,
  active,
  setActive,
  go,
  loading,
  empty,
}: {
  listId: string
  listed: SuggestionGroup[]
  active: number
  setActive: (index: number) => void
  go: (path: string) => void
  loading: boolean
  empty: boolean
}) => {
  // Position of each group's first item in the whole list.
  const offsets = listed.map((_, groupIndex) => listed.slice(0, groupIndex).reduce((count, group) => count + group.items.length, 0))
  const none = listed.every((group) => !group.items.length)
  return (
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
              <Option
                key={suggestion.id}
                suggestion={suggestion}
                id={`${listId}-${itemIndex}`}
                active={itemIndex === active}
                onChoose={() => go(suggestion.path)}
                onHover={() => setActive(itemIndex)}
              />
            )
          })}
        </div>
      ))}
      {!empty && loading && none && <p className="suggestion muted">{t('smartSearch.searching')}</p>}
      {empty && none && <p className="suggestion muted">{t('smartSearch.noneYet')}</p>}
    </div>
  )
}

// The arrows go through the suggestions (round), Escape closes them.
const moveActive = (
  event: KeyboardEvent<HTMLInputElement>,
  count: number,
  { setOpen, setActive }: { setOpen: (open: boolean) => void; setActive: (change: (index: number) => number) => void },
) => {
  if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && count) {
    event.preventDefault()
    if (event.key === 'ArrowDown') setOpen(true)
    setActive((index) => (event.key === 'ArrowDown' ? (index + 1) % count : index <= 0 ? count - 1 : index - 1))
  } else if (event.key === 'Escape') {
    setOpen(false)
    setActive(() => -1)
  }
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
  const [open, setOpen] = useState(false)
  const [active, setActive] = useState(-1)
  const recent = useRecentSearches(source)
  const { groups, loading } = useSuggestions(source, value, () => setActive(-1))
  const empty = !value.trim()
  const listed = empty ? (recent.length ? [{ items: recent }] : []) : groups

  // Keyboard navigation goes through all groups as one list.
  const flat = listed.flatMap((group) => group.items)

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

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => moveActive(event, flat.length, { setOpen, setActive })

  const showList = open && (empty ? Boolean(source.history) : flat.length > 0 || loading)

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
        <SuggestionList listId={listId} listed={listed} active={active} setActive={setActive} go={go} loading={loading} empty={empty} />
      )}
    </form>
  )
}
