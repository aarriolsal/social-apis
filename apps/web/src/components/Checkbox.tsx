import type { ReactNode } from 'react'
import { Icon } from './Icons'

type Props = { checked: boolean; onChange: () => void; children: ReactNode; name?: string; disabled?: boolean }

// A check box of the app: the real <input> (keyboard, screen readers, the label's click)
// hidden under a drawn box with a tick, the same in light and dark mode.
export const Checkbox = ({ checked, onChange, children, disabled }: Props) => (
  <label className={`check-option${checked ? ' checked' : ''}${disabled ? ' disabled' : ''}`}>
    <input type="checkbox" className="check-input" checked={checked} onChange={onChange} disabled={disabled} />
    <span className="check-box" aria-hidden="true">
      <Icon name="check" size={13} />
    </span>
    <span className="check-label">{children}</span>
  </label>
)

// One option among several (`name` groups them), drawn like the check box but round.
export const Radio = ({ checked, onChange, children, name }: Props) => (
  <label className={checked ? 'check-option checked' : 'check-option'}>
    <input type="radio" className="check-input" name={name} checked={checked} onChange={onChange} />
    <span className="check-box round" aria-hidden="true" />
    <span className="check-label">{children}</span>
  </label>
)
