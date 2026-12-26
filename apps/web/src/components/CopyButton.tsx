import { useState } from 'react'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

// Copies a text to the clipboard, saying so for a moment.
export const CopyButton = ({ text, label = t('explorer.copy') }: { text: string; label?: string }) => {
  const [copied, setCopied] = useState(false)
  return (
    <button
      type="button"
      className="text-button"
      onClick={() =>
        void navigator.clipboard.writeText(text).then(() => {
          setCopied(true)
          setTimeout(() => setCopied(false), 1500)
        })
      }
    >
      <Icon name={copied ? 'check' : 'copy'} size={14} /> {copied ? t('explorer.copied') : label}
    </button>
  )
}
