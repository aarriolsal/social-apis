import { Trans } from 'react-i18next'
import { useEffect, useState } from 'react'
import { Dialog } from '../components/Dialog'
import { Icon } from '../components/Icons'
import { t } from '../lib/i18n'

const ZIP = '/social-apis-extension.zip'

// The extension's version, if it's installed in this browser: its content script marks the
// page (`<html data-social-apis-extension>`) as soon as it loads, or later with an event.
const installedVersion = () => document.documentElement.dataset.socialApisExtension ?? null

const useInstalledExtension = () => {
  const [version, setVersion] = useState(installedVersion)
  useEffect(() => {
    const update = () => setVersion(installedVersion())
    document.addEventListener('social-apis-extension', update)
    update()
    return () => document.removeEventListener('social-apis-extension', update)
  }, [])
  return version
}

// The browser extension that sends the browser's session to this app in one click: whether
// it's installed here, where to get it, and how to install it in Chromium browsers and in Firefox.
export const BrowserExtension = () => {
  const [open, setOpen] = useState(false)
  const installed = useInstalledExtension()
  return (
    <div className="extension-offer">
      <span>
        <strong>
          {t('extension.title')}
          {installed && <span className="account-badge ok">{t('extension.installed', { version: installed })}</span>}
        </strong>
        <small className="muted">{installed ? t('extension.installedHint') : t('extension.offer')}</small>
      </span>
      <button type="button" className={installed ? 'text-button' : 'secondary-button'} onClick={() => setOpen(true)}>
        {installed ? t('extension.reinstall') : t('extension.install')}
      </button>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={t('extension.dialogTitle')}
        size="small"
        footer={
          <a className="primary-button" href={ZIP} download>
            <Icon name="download" size={16} /> {t('common.download')}
          </a>
        }
      >
        <div className="extension-steps">
          <section>
            <h3>Chrome, Edge, Brave, Opera, Vivaldi</h3>
            <ol>
              <li>{t('extension.chromeStep1')}</li>
              <li>
                <Trans i18nKey="extension.chromeStep2" components={{ strong: <strong />, code: <code />, kbd: <kbd /> }} />
              </li>
              <li>
                <Trans i18nKey="extension.chromeStep3" components={{ strong: <strong />, code: <code />, kbd: <kbd /> }} />
              </li>
            </ol>
          </section>
          <section>
            <h3>Firefox</h3>
            <ol>
              <li>
                <Trans i18nKey="extension.firefoxStep1" components={{ strong: <strong />, code: <code />, kbd: <kbd /> }} />
              </li>
              <li>
                <Trans i18nKey="extension.firefoxStep2" components={{ strong: <strong />, code: <code />, kbd: <kbd /> }} />
              </li>
            </ol>
            <p className="muted">{t('extension.firefoxNote')}</p>
          </section>
          <section>
            <h3>{t('extension.use')}</h3>
            <p>
              <Trans
                i18nKey="extension.useSteps"
                values={{ origin: window.location.origin }}
                components={{ strong: <strong />, code: <code />, kbd: <kbd /> }}
              />
            </p>
            <p className="muted">{t('extension.useNote')}</p>
          </section>
        </div>
      </Dialog>
    </div>
  )
}
