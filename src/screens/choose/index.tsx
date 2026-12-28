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
import './choose.css'

export { WeekSheet } from './Week'

/** No card runs and none is left in the plan. */
export function ChooseScreen() {
  const { open } = useNav()
  return (
    <Screen title="Your card this week">
      <p>
        <b>No card to suggest right now.</b>
      </p>
      <p>Choose one for next week, write your own, or bring back hidden cards and topics in Settings.</p>
      <div className="ui-grow" />
      <div className="ui-stackv">
        <Button onClick={() => open('choose')}>Choose a card</Button>
        <Button variant="outline" onClick={() => open('own')}>
          Write your own
        </Button>
        <Button variant="quiet" onClick={() => open('settings')}>
          Open Settings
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
    <Screen title={startsOn ? 'Starts Monday' : 'Your next week'} right={<BoonBalance balance={today.boons} onClick={() => open('boons')} />}>
      {today.cards.map((card) => (
        <Card key={card.runId} card={card} />
      ))}
      {startsOn ? (
        <p>
          Your {first ? 'first' : 'next'} card starts on {longDate(startsOn)}. There’s nothing to do until then.
        </p>
      ) : (
        <p>Your pause covers next week, so no card starts then. Your plan goes on after it.</p>
      )}
      {first && today.boons === 1 && <p className="ui-quiet">You begin with one boon.</p>}
      <div className="ui-grow" />
      <div className="ui-stackv">
        <Button variant="outline" onClick={() => setTab('year')}>
          Look at your year
        </Button>
        {!startsOn && (
          <Button variant="quiet" onClick={() => open('boons')}>
            Change the pause
          </Button>
        )}
        {startsOn && (
          <Button variant="quiet" onClick={() => open('week', startsOn)}>
            Change this card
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
  if (!plan) return sheet('Plan a card', 'wait', null)

  if (writing) {
    return sheet(
      'Write your own',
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
      `Choose for week ${plan.weekNo(plan.today.newCardStartsOn)}`,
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
      `Plan ${challenge.title}`,
      'week',
      <>
        <p>Which week?</p>
        <Rows
          rows={weeks.map((w) => ({
            id: w.week,
            suit: w.challenge?.suit ?? challenge.suit,
            title: `Week ${plan.weekNo(w.week)} · ${shortDate(w.week)}`,
            sub: w.challenge ? `Planned: ${w.challenge.title}` : 'Nothing planned',
            onClick: () => setWeek(w.week),
          }))}
        />
      </>,
    )
  }
  return sheet(
    challenge.title,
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
    <Sheet title={challengeId ? 'Change your card' : 'Write your own'} onClose={close}>
      {state &&
        (challengeId && !old ? (
          <p>This card isn’t there any more.</p>
        ) : (
          <OwnForm
            country={state.settings.country}
            old={old}
            onSaved={(id, cue) => {
              if (!old) return setSaved({ id, cue })
              toast('Card saved.')
              close()
            }}
          />
        ))}
    </Sheet>
  )
}
