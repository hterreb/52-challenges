/** The safety check of a running card, asked again after a pause (D32). The answer is kept nowhere. */
import { useState } from 'react'
import { safetyChecks } from '../../domain/safety'
import type { SafetyAsk, TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { leaveUncounted } from '../../net'
import { useAppState, useToday } from '../../store'
import { Button, Notice, Sheet } from '../../ui'
import { SafetyAdvice, SafetyQuestion } from '../choose/Safety'
import '../choose/choose.css'
import { send } from './actions'
import './today.css'

/** One open question at a time. Renders nothing when there is none. */
export function SafetyNotice({ today }: { today: TodayView }) {
  const { open } = useNav()
  const ask = today.askSafety?.[0]
  if (!ask) return null
  return (
    <div className="td-kept">
      <Notice
        title="Before you carry on"
        actions={
          <Button variant="outline" onClick={() => open('safety', ask.runId)}>
            Answer the safety question
          </Button>
        }
      >
        {`${ask.challenge.title}: you’ve had a pause, so we ask again.`}
      </Notice>
    </div>
  )
}

export function SafetySheet({ runId }: { runId: string }) {
  const { close } = useNav()
  const today = useToday()
  const [ask, setAsk] = useState<SafetyAsk>()
  // Kept from the start: the question leaves the view as soon as it is answered, and the advice stays.
  const open = today?.askSafety.find((a) => a.runId === runId)
  if (open && !ask) setAsk(open)

  return (
    <Sheet title="Welcome back" onClose={close}>
      {ask ? <Questions ask={ask} /> : today && <p>There’s nothing to answer for this card.</p>}
    </Sheet>
  )
}

function Questions({ ask }: { ask: SafetyAsk }) {
  const { close, toast } = useNav()
  const country = useAppState()?.settings.country ?? 'other'
  const [step, setStep] = useState(0)
  const [advice, setAdvice] = useState(false)
  const [busy, setBusy] = useState(false)
  const kind = ask.kinds[step]!
  const { blocks } = safetyChecks[kind]

  const answer = async (suitable: boolean) => {
    setBusy(true)
    // Before the save, so that the hide is never counted (D44).
    if (!suitable) leaveUncounted(ask.challenge.id)
    const outcome = await send({ type: 'answerSafety', runId: ask.runId, suitable })
    setBusy(false)
    if (!outcome.ok) toast(outcome.message)
    return outcome.ok
  }
  const pass = async () => {
    setAdvice(false)
    if (step + 1 < ask.kinds.length) setStep(step + 1)
    else if (await answer(true)) close()
  }
  const stop = async () => {
    if (await answer(false)) close()
  }

  const shared = { kind, country, busy, problem: null, running: true, onPass: pass }
  // A blocking check has stopped the card already, so there is only the way out.
  if (advice) return <SafetyAdvice key="advice" {...shared} onOther={blocks ? close : stop} />
  return (
    <SafetyQuestion
      key={kind}
      {...shared}
      suit={ask.challenge.suit}
      onOther={stop}
      again={{ title: ask.challenge.title, onLater: close }}
      onSome={() => {
        setAdvice(true)
        if (blocks) void answer(false)
      }}
    />
  )
}
