/** The safety check and what follows it. The answer is passed on as a callback and kept nowhere. */
import type { ReactNode } from 'react'
import { emergencyNumber, safetyChecks } from '../../domain/safety'
import type { SafetyKind, Suit } from '../../domain/types'
import { useNav } from '../../nav'
import { Button, SuitIcon } from '../../ui'
import { Step, Support } from './text'
import { t, tr } from '../../i18n'

interface CheckProps {
  kind: SafetyKind
  suit: Suit
  country: string
  busy: boolean
  problem: ReactNode
  /** “None of these”, or “Take this card” where nothing is asked. */
  onPass: () => void
  /** “Yes, or I’m not sure” */
  onSome: () => void
  onOther: () => void
  /** The card already runs and is asked again after a pause (D32). */
  running?: boolean
  /** The heading that names the card, what the answer decides, and a way to answer later or to change the card, if there is one. */
  about: { heading: string; note?: string; onLater?: () => void; onSwap?: () => void }
}

export function SafetyQuestion({ kind, suit, country, busy, problem, onPass, onSome, onOther, running, about }: CheckProps) {
  const check = safetyChecks[kind]
  return (
    <Step>
      <div className={`ch-check-head ui-suit-${suit}`}>
        <SuitIcon suit={suit} />
        <h3>{about.heading}</h3>
      </div>
      <p>{tr(check.intro)}</p>
      {check.items.length > 0 && (
        <ul className="ch-list">
          {check.items.map((item) => (
            <li key={item}>{tr(item)}</li>
          ))}
        </ul>
      )}
      {!running && check.footnote && <p>{tr(check.footnote)}</p>}
      {about.note && <p className="ui-quiet">{about.note}</p>}
      {check.limits.map((limit) => (
        <p key={limit} className="ui-quiet">
          {tr(limit)}
        </p>
      ))}
      {!check.answers && check.support && <Support country={country} kind={check.support} />}
      <div className="ui-grow" />
      {problem}
      <div className="ui-stackv">
        {check.answers ? (
          // Both look the same, so neither is the “right” button.
          <>
            <Button variant="outline" disabled={busy} onClick={onPass}>
              {tr(check.answers.none)}
            </Button>
            <Button variant="outline" disabled={busy} onClick={onSome}>
              {tr(check.answers.some)}
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy} onClick={onPass}>
              {running ? t('Keep this card') : t('Take this card')}
            </Button>
            <Button variant="quiet" onClick={onOther}>
              {running ? t('Stop this card') : t('Choose another card')}
            </Button>
          </>
        )}
        {about.onSwap && check.answers && (
          <Button variant="quiet" disabled={busy} onClick={about.onSwap}>
            {t('Swap for another card')}
          </Button>
        )}
        {about.onLater && (
          <Button variant="quiet" onClick={about.onLater}>
            {t('Ask me later')}
          </Button>
        )}
      </div>
    </Step>
  )
}

/** The sheet around it has `advice.title` as its title. */
export function SafetyAdvice({ kind, country, busy, problem, onPass, onOther, running }: Omit<CheckProps, 'suit' | 'onSome' | 'about'>) {
  const { open } = useNav()
  const check = safetyChecks[kind]
  const advice = check.advice!
  const number = emergencyNumber(country)
  // Where the card cannot go on, finding support is the main way out.
  const leads = check.support && check.blocks
  return (
    <Step>
      <p>{tr(advice.body)}</p>
      {advice.emergency && (
        <div className="ch-box">
          <b>{tr(advice.emergency.title)}</b>
          <p>{tr(advice.emergency.body)}</p>
          <p>{number ? <a href={`tel:${number}`}>{t('Call {number}', { number })}</a> : t('Call your local emergency number.')}</p>
        </div>
      )}
      {advice.after && <p>{tr(advice.after)}</p>}
      {check.support && <Support country={country} kind={check.support} />}
      <div className="ui-grow" />
      {problem}
      <div className="ui-stackv">
        {check.support && (
          <Button variant={leads ? 'solid' : 'outline'} onClick={() => open('support')}>
            {t('Find support near me')}
          </Button>
        )}
        {check.blocks ? (
          <Button variant={leads ? 'outline' : 'solid'} onClick={onOther}>{running ? t('Back to today') : t('Choose another card')}</Button>
        ) : (
          <>
            <Button disabled={busy} onClick={onPass}>
              {running ? t('Keep this card') : t('Take this card')}
            </Button>
            <Button variant="outline" onClick={onOther}>
              {running ? t('Stop this card') : t('Choose another card')}
            </Button>
          </>
        )}
      </div>
    </Step>
  )
}
