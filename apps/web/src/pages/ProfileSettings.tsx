import type { ReactNode } from 'react'
import { Checkbox } from '../components/Checkbox'
import { Icon, type IconName } from '../components/Icons'
import { language, LANGUAGES, t, type LanguageChoice } from '../lib/i18n'
import { languageName } from '../lib/media'
import { setPreference, THEMES, usePreferences, type Preferences, type Theme } from '../lib/preferences'

const THEME_ICON: Record<Theme, IconName> = { system: 'monitor', light: 'sun', dark: 'moon' }

// One of a few options, as buttons in a row (the chosen one marked).
const Options = <T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { id: T; label: string }[]
  onChange: (value: T) => void
}) => (
  <div className="segmented" role="radiogroup" aria-label={label}>
    {options.map((option) => (
      <button
        key={option.id}
        type="button"
        role="radio"
        aria-checked={value === option.id}
        className={value === option.id ? 'active' : undefined}
        onClick={() => onChange(option.id)}
      >
        {option.label}
      </button>
    ))}
  </div>
)

const Setting = ({ title, note, children }: { title: string; note?: string; children: ReactNode }) => (
  <div className="settings-row">
    <div className="settings-text">
      <strong>{title}</strong>
      {note && <small className="muted">{note}</small>}
    </div>
    {children}
  </div>
)

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase(language()) + text.slice(1)

// The subtitles: off, the app's languages, and the one chosen in a video if it's another.
const subtitleOptions = (current: string) =>
  [
    'off',
    ...LANGUAGES.map((item) => item.id),
    ...(current === 'off' || LANGUAGES.some((item) => item.id === current) ? [] : [current]),
  ].map((id) => ({ id, label: id === 'off' ? t('settings.subtitlesOff') : capitalize(languageName(id)) }))

// «Ajustes» of the profile: how the app looks and behaves for this user (in every browser
// when there is a database).
export const ProfileSettings = () => {
  const preferences = usePreferences()
  const set =
    <K extends keyof Preferences>(key: K) =>
    (value: Preferences[K]) =>
      setPreference(key, value)

  return (
    <div className="settings">
      <section className="profile-card" aria-labelledby="settings-look">
        <h2 id="settings-look">{t('settings.look')}</h2>
        <div className="theme-options" role="radiogroup" aria-label={t('settings.theme')}>
          {THEMES.map((theme) => (
            <button
              key={theme}
              type="button"
              role="radio"
              aria-checked={preferences.theme === theme}
              className={preferences.theme === theme ? 'theme-option active' : 'theme-option'}
              onClick={() => setPreference('theme', theme)}
            >
              <span className={`theme-preview ${theme}`} aria-hidden="true">
                <Icon name={THEME_ICON[theme]} size={20} />
              </span>
              <span>{t(`settings.themes.${theme}`)}</span>
            </button>
          ))}
        </div>
        <Setting title={t('settings.sidebar')} note={t('settings.sidebarNote')}>
          <Options
            label={t('settings.sidebar')}
            value={preferences.sidebar}
            options={[
              { id: 'expanded', label: t('settings.expanded') },
              { id: 'collapsed', label: t('settings.collapsed') },
            ]}
            onChange={set('sidebar')}
          />
        </Setting>
      </section>

      <section className="profile-card" aria-labelledby="settings-language">
        <h2 id="settings-language">{t('settings.language')}</h2>
        <Setting title={t('settings.languageTitle')} note={t('settings.languageNote')}>
          <Options<LanguageChoice>
            label={t('settings.language')}
            value={preferences.language}
            options={[{ id: 'system', label: t('settings.system') }, ...LANGUAGES.map((item) => ({ id: item.id, label: item.label }))]}
            onChange={set('language')}
          />
        </Setting>
      </section>

      <section className="profile-card" aria-labelledby="settings-videos">
        <h2 id="settings-videos">{t('settings.videos')}</h2>
        <Setting title={t('settings.autoplay')} note={t('settings.autoplayNote')}>
          <Checkbox checked={preferences.autoplay} onChange={() => setPreference('autoplay', !preferences.autoplay)}>
            {preferences.autoplay ? t('settings.on') : t('settings.off')}
          </Checkbox>
        </Setting>
        <Setting title={t('settings.subtitles')} note={t('settings.subtitlesNote')}>
          <Options
            label={t('settings.subtitles')}
            value={preferences.subtitles}
            options={subtitleOptions(preferences.subtitles)}
            onChange={set('subtitles')}
          />
        </Setting>
      </section>
    </div>
  )
}
