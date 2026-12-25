import { useState } from 'react'
import { Link } from 'react-router'
import { Dialog } from './Dialog'
import { Icon } from './Icons'
import { t } from '../lib/i18n'

// A link of a profile: `to` opens a page of the app; `href` goes out (in a new tab).
export type ProfileLinkItem = { label: string } & ({ to: string; href?: undefined } | { href: string; to?: undefined })

const ProfileLinkAnchor = ({ link, onClick }: { link: ProfileLinkItem; onClick?: () => void }) =>
  link.to !== undefined ? (
    <Link to={link.to} className="profile-link" onClick={onClick}>
      <Icon name="link" size={14} /> {link.label}
    </Link>
  ) : (
    <a href={link.href} target="_blank" rel="noreferrer noopener" className="profile-link" onClick={onClick}>
      <Icon name="external" size={14} /> {link.label}
    </a>
  )

// A profile's links: one goes straight there; with more, the first and «+N» together, and a
// press anywhere on them opens a small dialog with all of them.
export const ProfileLinks = ({ links, title = t('profileLinks.title') }: { links: ProfileLinkItem[]; title?: string }) => {
  const [open, setOpen] = useState(false)
  if (!links.length) return null
  if (links.length === 1) return <ProfileLinkAnchor link={links[0]} />
  return (
    <>
      <button
        type="button"
        className="profile-links-more"
        onClick={() => setOpen(true)}
        aria-label={t('profileLinks.all', { count: links.length })}
      >
        <span className="profile-link">
          <Icon name="link" size={14} /> {links[0].label}
        </span>
        <span className="profile-links-count">+{links.length - 1}</span>
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title} size="small">
        <ul className="profile-links-list">
          {links.map((link) => (
            <li key={link.to ?? link.href}>
              <ProfileLinkAnchor link={link} onClick={() => setOpen(false)} />
            </li>
          ))}
        </ul>
      </Dialog>
    </>
  )
}
