/**
 * iPhone and iPad in a browser tab (D42). The app works fully here. Installing is an offer, and the
 * installed app has its own storage, so someone with data gets help to take it along.
 */
import type { ReactNode } from 'react'
import { APP_NAME } from '../../config'
import { Button, Screen } from '../../ui'
import { Imprint } from '../settings/Imprint'
import { t } from '../../i18n'

const picture = (children: ReactNode) => (
  <svg className="su-picture" viewBox="0 0 32 32" aria-hidden="true">
    {children}
  </svg>
)

const share = picture(<path d="M16 20V4m0 0-5 5m5-5 5 5M10 13H7v15h18V13h-3" />)
const add = picture(
  <>
    <rect x="4" y="4" width="24" height="24" rx="6" />
    <path d="M16 10v12M10 16h12" />
  </>,
)
const file = picture(<path d="M8 3h11l6 6v20H8zM19 3v6h6M16 14v10m0 0-4-4m4 4 4-4" />)
const open = <img className="su-picture" src="/favicon.svg" alt="" />

function Step({ picture, title, children }: { picture: ReactNode; title: string; children: ReactNode }) {
  return (
    <li className="su-step">
      {picture}
      <span>
        <b>{title}</b> {children}
      </span>
    </li>
  )
}

const addSteps = (
  <>
    <Step picture={share} title={t('Tap Share')}>
      {t('in Safari’s bar')}
    </Step>
    <Step picture={add} title={t('Choose Add to Home Screen')}>
      {t('then tap Add')}
    </Step>
  </>
)

export function InstallScreen({ safari, onSkip }: { safari: boolean; onSkip: () => void }) {
  return (
    <Screen title={t('Add it to your phone?')}>
      <p>
        {t('{app} works fully here in {browser}. Added to the Home Screen it can also remind you.', { app: APP_NAME, browser: safari ? 'Safari' : t('this browser') })}
      </p>
      <p>{t('The installed app starts empty, because the two don’t share data. You can still move later with a backup file.')}</p>
      {!safari && (
        <>
          <p>{t('To install it, open this page in Safari. Copy this address, open Safari and paste it in the bar.')}</p>
          <p className="su-address">{location.origin}</p>
          <p>{t('Then, in Safari:')}</p>
        </>
      )}
      <ol className="su-steps">
        {addSteps}
        <Step picture={open} title={t('Open it from your Home Screen')}>
          {t('and start there')}
        </Step>
      </ol>
      <div className="ui-grow" />
      <Button variant="outline" onClick={onSkip}>{safari ? t('Carry on in Safari') : t('Carry on here')}</Button>
      <Imprint />
    </Screen>
  )
}

/** For someone who already has data in the browser: how to take it to the installed app. */
export function MoveToApp({ safari }: { safari: boolean }) {
  return (
    <section className="ui-stackv" aria-labelledby="su-move">
      <h3 id="su-move">{t('Move to your Home Screen')}</h3>
      <p>
        {t('The installed app starts empty, because it doesn’t share data with {browser}. A backup file takes yours along:', { browser: safari ? 'Safari' : t('this browser') })}
      </p>
      <ol className="su-steps">
        <Step picture={file} title={t('Save a backup')}>
          {t('with the button above, and keep the file on this phone')}
        </Step>
        {!safari && (
          <Step picture={share} title={t('Open this page in Safari')}>
            {t('at')} <span className="su-address">{location.origin}</span>
          </Step>
        )}
        {addSteps}
        <Step picture={open} title={t('Open it from your Home Screen')}>
          {t('tap Load a backup under “Used the app before?”')}
        </Step>
      </ol>
      <p>{t('From then on, use the installed app. What you do here doesn’t reach it.')}</p>
    </section>
  )
}
