/** The safety check and what follows it. The answer is passed on as a callback and kept nowhere. */
import { useCallback, type ReactNode } from 'react'
import { emergencyNumber, safetyChecks } from '../../domain/safety'
import type { SafetyKind, Suit } from '../../domain/types'
import { useNav } from '../../nav'
import { Button, SuitIcon } from '../../ui'
import { Support } from './text'

/** A new step is read out from its top. */
function Step({ children }: { children: ReactNode }) {
  const focus = useCallback((el: HTMLDivElement | null) => el?.focus(), [])
  return (
    <div className="ch-step" ref={focus} tabIndex={-1}>
      {children}
    </div>
  )
}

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
  /** The heading that names the card, what the answer decides, and a way to answer later. */
  about: { heading: string; note?: string; onLater: () => void }
}

export function SafetyQuestion({ kind, suit, country, busy, problem, onPass, onSome, onOther, running, about }: CheckProps) {
  const check = safetyChecks[kind]
  return (
    <Step>
      <div className={`ch-check-head ui-suit-${suit}`}>
        <SuitIcon suit={suit} />
        <h3>{about.heading}</h3>
      </div>
      <p>{check.intro}</p>
      {check.items.length > 0 && (
        <ul className="ch-list">
          {check.items.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
      {!running && check.footnote && <p className="ui-quiet">{check.footnote}</p>}
      {about.note && <p className="ui-quiet">{about.note}</p>}
      {check.limits.map((limit) => (
        <p key={limit} className="ui-quiet">
          {limit}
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
              {check.answers.none}
            </Button>
            <Button variant="outline" disabled={busy} onClick={onSome}>
              {check.answers.some}
            </Button>
          </>
        ) : (
          <>
            <Button disabled={busy} onClick={onPass}>
              {running ? 'Keep this card' : 'Take this card'}
            </Button>
            <Button variant="quiet" onClick={onOther}>
              {running ? 'Stop this card' : 'Choose another card'}
            </Button>
          </>
        )}
        <Button variant="quiet" onClick={about.onLater}>
          Ask me later
        </Button>
      </div>
    </Step>
  )
}

export function SafetyAdvice({ kind, country, busy, problem, onPass, onOther, running }: Omit<CheckProps, 'suit' | 'onSome' | 'about'>) {
  const { open } = useNav()
  const check = safetyChecks[kind]
  const advice = check.advice!
  const number = emergencyNumber(country)
  // Where the card cannot go on, finding support is the main way out.
  const leads = check.support && check.blocks
  return (
    <Step>
      <h3>{advice.title}</h3>
      <p>{advice.body}</p>
      {advice.emergency && (
        <div className="ch-box">
          <b>{advice.emergency.title}</b>
          <p>{advice.emergency.body}</p>
          <p>{number ? <a href={`tel:${number}`}>Call {number}</a> : 'Call your local emergency number.'}</p>
        </div>
      )}
      {advice.after && <p>{advice.after}</p>}
      {check.support && <Support country={country} kind={check.support} />}
      <div className="ui-grow" />
      {problem}
      <div className="ui-stackv">
        {check.support && (
          <Button variant={leads ? 'solid' : 'outline'} onClick={() => open('support')}>
            Find support near me
          </Button>
        )}
        {check.blocks ? (
          <Button variant={leads ? 'outline' : 'solid'} onClick={onOther}>{running ? 'Back to today' : 'Choose another card'}</Button>
        ) : (
          <>
            <Button disabled={busy} onClick={onPass}>
              {running ? 'Keep this card' : 'Take this card'}
            </Button>
            <Button variant="outline" onClick={onOther}>
              {running ? 'Stop this card' : 'Choose another card'}
            </Button>
          </>
        )}
      </div>
    </Step>
  )
}
