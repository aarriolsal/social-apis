import { t } from '../lib/i18n'
export const Avatar = ({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) => (
  <span className="avatar" style={{ width: size, height: size }}>
    {src ? (
      <img src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
    ) : (
      <span aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
    )}
  </span>
)

export const VerifiedBadge = () => (
  <svg className="verified" viewBox="0 0 24 24" role="img" aria-label={t('common.verified')}>
    <path
      fill="currentColor"
      d="M12 1.5l2.6 1.9 3.2-.1 1 3 2.6 1.9-1 3 1 3-2.6 1.9-1 3-3.2-.1L12 22.5l-2.6-1.9-3.2.1-1-3-2.6-1.9 1-3-1-3 2.6-1.9 1-3 3.2.1z"
    />
    <path fill="none" stroke="var(--bg)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M8 12.3l2.7 2.7L16.2 9.4" />
  </svg>
)
