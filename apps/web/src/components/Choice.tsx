import { useId, useState } from 'react'

export type ChoiceOption = { value: string; label: string }

// Long lists get a box to find an option.
const SEARCH_FROM = 12

const useFind = (options: ChoiceOption[], searchable: boolean) => {
  const [find, setFind] = useState('')
  const wanted = find.trim().toLocaleLowerCase()
  const shown = wanted ? options.filter((option) => option.label.toLocaleLowerCase().includes(wanted)) : options
  const box =
    searchable && options.length >= SEARCH_FROM ? (
      <input
        type="search"
        className="choice-find"
        value={find}
        onChange={(event) => setFind(event.target.value)}
        placeholder="Buscar…"
        aria-label="Buscar"
      />
    ) : null
  const empty = wanted && !shown.length ? <p className="muted choice-empty">Ninguno con «{find.trim()}».</p> : null
  return { shown, box, empty, finding: Boolean(wanted) }
}

// One option of a list (or none): a list of radio buttons, `none` first.
export const SingleSelect = ({
  options,
  value,
  onChange,
  none,
  label,
  searchable = true,
}: {
  options: ChoiceOption[]
  value: string | null
  onChange: (value: string | null) => void
  // What choosing nothing means («Global», «Cualquiera»…).
  none: string
  label: string
  searchable?: boolean
}) => {
  const name = useId()
  const { shown, box, empty, finding } = useFind(options, searchable)
  return (
    <div className="choice">
      {box}
      <div className="choice-list" role="radiogroup" aria-label={label}>
        {!finding && (
          <label className={!value ? 'choice-item checked' : 'choice-item'}>
            <input type="radio" name={name} checked={!value} onChange={() => onChange(null)} />
            {none}
          </label>
        )}
        {shown.map((option) => (
          <label key={option.value} className={value === option.value ? 'choice-item checked' : 'choice-item'}>
            <input type="radio" name={name} checked={value === option.value} onChange={() => onChange(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
      {empty}
    </div>
  )
}

// Several options of a list: check boxes, with how many are marked and a way to clear them.
export const MultiSelect = ({
  options,
  values,
  onChange,
  label,
  searchable = true,
  allLabel,
}: {
  options: ChoiceOption[]
  values: string[]
  onChange: (values: string[]) => void
  label: string
  searchable?: boolean
  // What none marked means, if it means something («Todas»).
  allLabel?: string
}) => {
  const { shown, box, empty } = useFind(options, searchable)
  const toggle = (value: string) => onChange(values.includes(value) ? values.filter((item) => item !== value) : [...values, value])
  return (
    <div className="choice">
      {box}
      <p className="choice-summary muted">
        {values.length ? `${values.length} ${values.length === 1 ? 'marcado' : 'marcados'}` : (allLabel ?? 'Ninguno marcado')}
        {values.length > 0 && (
          <button type="button" className="text-button" onClick={() => onChange([])}>
            Quitar
          </button>
        )}
      </p>
      <div className="choice-list" role="group" aria-label={label}>
        {shown.map((option) => (
          <label key={option.value} className={values.includes(option.value) ? 'choice-item checked' : 'choice-item'}>
            <input type="checkbox" checked={values.includes(option.value)} onChange={() => toggle(option.value)} />
            {option.label}
          </label>
        ))}
      </div>
      {empty}
    </div>
  )
}
