import type { ReactNode } from 'react'

type Props = { checked: boolean; onChange: () => void; children?: ReactNode; label?: string; disabled?: boolean }

// An on/off switch: the real check box (keyboard, screen readers: role="switch") under a
// drawn track. `label`: its name when there's no visible text.
export const Switch = ({ checked, onChange, children, label, disabled }: Props) => (
  <label className={disabled ? 'switch disabled' : 'switch'}>
    <input type="checkbox" role="switch" checked={checked} onChange={onChange} aria-label={label} disabled={disabled} />
    <span className="switch-track" aria-hidden="true" />
    {children}
  </label>
)
