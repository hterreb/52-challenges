/** The safety check of a planned card (D24), or of a running one after a pause (D32). The answer is kept nowhere. */
import { useState } from 'react'
import { safetyChecks } from '../../domain/safety'
import type { Command, SafetyAsk, SafetyKind, TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { leaveUncounted } from '../../net'
import { useAppState, useToday } from '../../store'
import { Button, Notice, Sheet } from '../../ui'
import { SafetyAdvice, SafetyQuestion } from '../choose/Safety'
import '../choose/choose.css'
import { send } from './actions'
import './today.css'

/** 'Next week: No alcohol' */
const plannedFor = ({ challenge, startsOn }: SafetyAsk, today?: TodayView) =>
  `${today && startsOn! <= today.date ? 'This' : 'Next'} week: ${challenge.title}`

/** One open question at a time. Renders nothing when there is none. */
export function SafetyNotice({ today }: { today: TodayView }) {
  const { open } = useNav()
  const ask = today.askSafety[0]
  if (!ask) return null
  return (
    <div className="td-kept">
      <Notice
        title={ask.startsOn ? plannedFor(ask, today) : 'Before you carry on'}
        actions={
          <Button variant="outline" onClick={() => open('safety', ask.runId)}>
            Answer the safety question
          </Button>
        }
      >
        {ask.startsOn ? 'There’s a short question before it starts.' : `${ask.challenge.title}: you’ve had a pause, so we ask again.`}
      </Notice>
    </div>
  )
}

export function SafetySheet({ runId }: { runId: string }) {
  const { close, replace } = useNav()
  const today = useToday()
  const [ask, setAsk] = useState<SafetyAsk>()
  /** The check that was answered with “Yes, or I’m not sure”. */
  const [advice, setAdvice] = useState<SafetyKind>()
  // Kept from the start: the question leaves the view as soon as it is answered, and the advice stays.
  const open = today?.askSafety.find((a) => a.runId === runId)
  if (open && !ask) setAsk(open)

  const ahead = ask?.startsOn && today && ask.startsOn > today.date
  const title = advice ? safetyChecks[advice].advice!.title : !ask?.startsOn ? 'Welcome back' : ahead ? 'Before Monday' : 'Before you start'
  // Its week has another card already. The week names it, and the person can choose one there.
  const onDone = (away?: boolean) => (away && ask?.startsOn ? replace('week', ask.startsOn) : close())
  return (
    <Sheet title={title} onClose={close}>
      {ask ? <Questions ask={ask} advice={advice} onAdvice={setAdvice} onDone={onDone} /> : today && <p>There’s nothing to answer for this card.</p>}
    </Sheet>
  )
}

/** `onDone(true)`: the card was put away or swapped. */
function Questions({ ask, advice, onAdvice, onDone }: {
  ask: SafetyAsk
  advice?: SafetyKind
  onAdvice: (kind?: SafetyKind) => void
  onDone: (away?: boolean) => void
}) {
  const { toast } = useNav()
  const today = useToday()
  const state = useAppState()
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  // The support and the emergency number depend on the country, so nothing shows before it is known.
  if (!state) return null
  const { country } = state.settings
  const { challenge, startsOn, kinds } = ask
  const kind = kinds[step]!
  const { blocks } = safetyChecks[kind]

  const run = async (command: Command) => {
    setBusy(true)
    const outcome = await send(command)
    setBusy(false)
    if (!outcome.ok) toast(outcome.message)
    return outcome.ok
  }
  const answer = (suitable: boolean) => {
    // Before the save, so that the hide is never counted (D44).
    if (!suitable) leaveUncounted(challenge.id)
    return run({ type: 'answerSafety', runId: ask.runId, suitable })
  }
  const pass = async () => {
    onAdvice(undefined)
    if (step + 1 < kinds.length) setStep(step + 1)
    else if (await answer(true)) onDone()
  }
  const stop = async () => {
    // Advice alone hides nothing: the week gets another card.
    if (await (startsOn ? run({ type: 'swapWeek', week: startsOn }) : answer(false))) onDone(true)
  }

  const shared = { kind, country, busy, problem: null, running: !startsOn, onPass: pass }
  // A blocking check has put the card away already, so there is only the way out.
  if (advice) return <SafetyAdvice key="advice" {...shared} onOther={blocks ? () => onDone(true) : stop} />
  // The workout check only advises, so its card starts without an answer too.
  const waits = kinds.some((k) => k !== 'workout')
  return (
    <SafetyQuestion
      key={kind}
      {...shared}
      suit={challenge.suit}
      onOther={stop}
      about={{
        // An own amount can bring a check that the title does not explain (D8).
        heading: !startsOn
          ? `Before ${challenge.title} carries on`
          : `${plannedFor(ask, today)}${kind === challenge.safety ? '' : `. ${safetyChecks[kind].title}`}`,
        note: !startsOn
          ? 'Much can change during a pause, so we ask again. Your answer isn’t saved.'
          : !waits
            ? undefined
            : today && startsOn <= today.date
              ? 'Your first check-in waits for the answer.'
              : 'Without an answer by Monday, another card takes the week and this one waits for later.',
        onLater: () => onDone(),
      }}
      onSome={() => {
        onAdvice(kind)
        if (blocks) void answer(false)
      }}
    />
  )
}
