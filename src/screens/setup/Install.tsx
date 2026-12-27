/** iPhone and iPad in a browser tab: the installed app has separate storage, so install comes first. */
import type { ReactNode } from 'react'
import { APP_NAME } from '../../config'
import { Button, Screen } from '../../ui'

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

export function InstallScreen({ safari, onSkip }: { safari: boolean; onSkip: () => void }) {
  return (
    <Screen title="Install it first">
      <p>
        Your card is saved in the installed app, not in {safari ? 'Safari' : 'this browser'}. If you start here, you’d lose your first week.
      </p>
      {!safari && (
        <>
          <p>To install {APP_NAME}, open this page in Safari. Copy this address, open Safari and paste it in the bar.</p>
          <p className="su-address">{location.origin}</p>
          <p>Then, in Safari:</p>
        </>
      )}
      <ol className="su-steps">
        <Step picture={share} title="Tap Share">
          in Safari’s bar
        </Step>
        <Step picture={add} title="Choose Add to Home Screen">
          then tap Add
        </Step>
        <Step picture={open} title="Open it from your Home Screen">
          and pick your first card
        </Step>
      </ol>
      <div className="ui-grow" />
      <Button variant="quiet" onClick={onSkip}>
        {safari ? 'Look around in Safari first' : 'Look around here first'}
      </Button>
    </Screen>
  )
}
