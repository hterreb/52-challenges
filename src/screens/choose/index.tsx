import { useState, type ReactNode } from 'react'
import { engine } from '../../domain/engine'
import type { TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { useAppState } from '../../store'
import { BoonBalance, Button, Card, Screen, Sheet } from '../../ui'
import { AmountStep } from './Amount'
import type { CueDraft } from './CuePicker'
import { Library } from './Library'
import { OwnForm } from './OwnForm'
import { Rows } from './rows'
import { longDate, shortDate, Step } from './text'
import { usePlan } from './usePlan'
import { putLine } from './Week'
import { t, tr } from '../../i18n'
import './choose.css'

export { SwapSheet } from './Swap'
export { WeekSheet } from './Week'

/** No card runs and none is left in the plan. */
export function ChooseScreen() {
  const { open } = useNav()
  return (
    <Screen title={t('Your card this week')}>
      <p>
        <b>{t('No card to suggest right now.')}</b>
      </p>
      <p>{t('Choose one for next week, write your own, or bring back hidden cards and topics in Settings.')}</p>
      <div className="ui-grow" />
      <div className="ui-stackv">
        <Button onClick={() => open('choose')}>{t('Choose a card')}</Button>
        <Button variant="outline" onClick={() => open('own')}>
          {t('Write your own')}
        </Button>
        <Button variant="quiet" onClick={() => open('settings')}>
          {t('Open Settings')}
        </Button>
      </div>
    </Screen>
  )
}

/** The planned card has not started yet. */
export function WaitingScreen({ today }: { today: TodayView }) {
  const { open, setTab } = useNav()
  const first = today.weekIndex === 0
  const { startsOn } = today
  return (
    <Screen title={startsOn ? t('Starts Monday') : t('Your next week')} right={<BoonBalance balance={today.boons} onClick={() => open('boons')} />}>
      {today.cards.map((card) => (
        <Card key={card.runId} card={card} />
      ))}
      {startsOn ? (
        <p>
          {t(first ? 'Your first card starts on {date}. There’s nothing to do until then.' : 'Your next card starts on {date}. There’s nothing to do until then.', { date: longDate(startsOn) })}
        </p>
      ) : (
        <p>{t('Your pause covers next week, so no card starts then. Your plan goes on after it.')}</p>
      )}
      <div className="ui-grow" />
      <div className="ui-stackv">
        <Button variant="outline" onClick={() => setTab('year')}>
          {t('Look at your year')}
        </Button>
        {!startsOn && (
          <Button variant="quiet" onClick={() => open('boons')}>
            {t('Change the pause')}
          </Button>
        )}
        {startsOn && (
          <Button variant="quiet" onClick={() => open('week', startsOn)}>
            {t('Change this card')}
          </Button>
        )}
      </div>
    </Screen>
  )
}

/** Plans a card the person picked: first the week, then the amount. Without one, a card for next week is picked first. */
export function ChooseSheet({ challengeId, initialCue }: { challengeId?: string; initialCue?: CueDraft }) {
  const { close, toast } = useNav()
  const plan = usePlan()
  const [id, setId] = useState(challengeId)
  const [week, setWeek] = useState<string>()
  const [writing, setWriting] = useState(false)
  const [cue, setCue] = useState(initialCue)

  const challenge = plan && engine.allChallenges(plan.state).find((c) => c.id === id)
  const target = challengeId ? week : plan?.today.newCardStartsOn
  const sheet = (title: string, key: string, children: ReactNode) => (
    <Sheet title={title} onClose={close}>
      <Step key={key}>{children}</Step>
    </Sheet>
  )
  if (!plan) return sheet(t('Plan a card'), 'wait', null)

  if (writing) {
    return sheet(
      t('Write your own'),
      'own',
      <OwnForm
        country={plan.state.settings.country}
        onBack={() => setWriting(false)}
        onSaved={(made, chosen) => {
          setId(made)
          setCue(chosen)
          setWriting(false)
        }}
      />,
    )
  }
  if (!challenge) {
    return sheet(
      t('Choose for week {no}', { no: plan.weekNo(plan.today.newCardStartsOn) }),
      'library',
      <Library plan={plan} onPick={setId} onOwn={() => setWriting(true)} />,
    )
  }
  if (!target) {
    const changeable = plan.coming.filter((w) => w.canChange)
    // With nothing planned, next week is still there to take.
    const weeks = changeable.some((w) => w.week === plan.today.newCardStartsOn)
      ? changeable
      : [{ week: plan.today.newCardStartsOn, challenge: undefined }, ...changeable]
    return sheet(
      t('Plan {title}', { title: tr(challenge.title) }),
      'week',
      <>
        <p>{t('Which week?')}</p>
        <Rows
          rows={weeks.map((w) => ({
            id: w.week,
            card: w.challenge ?? challenge,
            title: t('Week {week} · {date}', { week: plan.weekNo(w.week), date: shortDate(w.week) }),
            sub: w.challenge ? t('Planned: {title}', { title: tr(w.challenge.title) }) : t('Nothing planned'),
            onClick: () => setWeek(w.week),
          }))}
        />
      </>,
    )
  }
  return sheet(
    tr(challenge.title),
    'amount',
    <AmountStep
      plan={plan}
      week={target}
      challenge={challenge}
      initialCue={cue}
      onBack={() => (challengeId ? setWeek(undefined) : setId(undefined))}
      onDone={(needsCheck) => {
        toast(putLine(challenge.title, plan.weekNo(target), needsCheck))
        // Back to where the card was picked: the plan, the saved cards or its details.
        close()
      }}
    />,
  )
}

/** Writes a new card and plans it, or changes the card with `challengeId`. */
export function OwnSheet({ challengeId }: { challengeId?: string }) {
  const { close, toast } = useNav()
  const state = useAppState()
  const [saved, setSaved] = useState<{ id: string; cue: CueDraft }>()
  const old = state?.own.find((c) => c.id === challengeId && !c.deleted)

  if (saved) return <ChooseSheet challengeId={saved.id} initialCue={saved.cue} />
  return (
    <Sheet title={challengeId ? t('Change your card') : t('Write your own')} onClose={close}>
      {state &&
        (challengeId && !old ? (
          <p>{t('This card isn’t there any more.')}</p>
        ) : (
          <OwnForm
            country={state.settings.country}
            old={old}
            onSaved={(id, cue) => {
              if (!old) return setSaved({ id, cue })
              toast(t('Card saved.'))
              close()
            }}
          />
        ))}
    </Sheet>
  )
}
