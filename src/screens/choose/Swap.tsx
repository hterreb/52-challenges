/** A boon swaps a running card in the middle of its week (D62). The safety check comes before the boon is spent. */
import { useState } from 'react'
import { engine } from '../../domain/engine'
import { safetyChecks } from '../../domain/safety'
import type { CardSetup, Refusal, SafetyKind } from '../../domain/types'
import { useNav } from '../../nav'
import { leaveUncounted } from '../../net'
import { dispatch } from '../../store'
import { Sheet } from '../../ui'
import { AmountStep } from './Amount'
import { Library } from './Library'
import { OwnForm } from './OwnForm'
import { SafetyAdvice, SafetyQuestion } from './Safety'
import { Refused, Step } from './text'
import { usePlan } from './usePlan'
import type { CueDraft } from './CuePicker'
import { t, tr } from '../../i18n'

export function SwapSheet({ runId }: { runId: string }) {
  const { close, toast } = useNav()
  const plan = usePlan()
  const [id, setId] = useState<string>()
  const [cue, setCue] = useState<CueDraft>()
  const [writing, setWriting] = useState(false)
  /** The card as the person set it up, and the checks that are still open. */
  const [asked, setAsked] = useState<{ card: CardSetup; kinds: SafetyKind[] }>()
  const [advice, setAdvice] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()

  const old = plan?.today.cards.find((c) => c.runId === runId)
  const challenge = plan && engine.allChallenges(plan.state).find((c) => c.id === id)
  if (!plan || !old) return <Sheet title={t('Swap a card')} onClose={close}>{plan && <p>{t('That card isn’t running any more.')}</p>}</Sheet>
  const { country } = plan.state.settings

  const swap = async (card: CardSetup, cleared = false): Promise<Refusal | 'notSaved' | undefined> => {
    try {
      const result = await dispatch({ type: 'swapCard', runId, ...card, cleared })
      if (!result.ok) return result.reason
      toast(t('Swapped. Your days so far stay.'))
      close()
    } catch {
      return 'notSaved'
    }
  }
  const back = () => {
    setAsked(undefined)
    setAdvice(false)
    setProblem(undefined)
    setId(undefined)
  }

  if (asked && challenge) {
    const [kind, ...rest] = asked.kinds
    const check = safetyChecks[kind!]
    const pass = async () => {
      setAdvice(false)
      if (rest.length) return setAsked({ card: asked.card, kinds: rest })
      setBusy(true)
      setProblem(await swap(asked.card, true))
      setBusy(false)
    }
    const some = () => {
      setAdvice(true)
      if (!check.blocks) return
      // Before the save, so that the hide is never counted (D44).
      leaveUncounted(challenge.id)
      void dispatch({ type: 'hideChallenge', challengeId: challenge.id }).catch(() => {})
    }
    const shared = { kind: kind!, country, busy, problem: problem && <Refused reason={problem} country={country} />, onPass: pass, onOther: back }
    return (
      <Sheet title={advice ? tr(check.advice!.title) : t('Before you swap')} onClose={close}>
        {advice ? (
          <SafetyAdvice key="advice" {...shared} />
        ) : (
          <SafetyQuestion
            key={kind}
            {...shared}
            suit={challenge.suit}
            about={{ heading: kind === challenge.safety ? tr(challenge.title) : `${tr(challenge.title)}. ${tr(check.title)}`, note: t('Your answer isn’t saved.') }}
            onSome={some}
          />
        )}
      </Sheet>
    )
  }

  if (writing) {
    return (
      <Sheet title={t('Write your own')} onClose={close}>
        <Step key="own">
          <OwnForm
            country={country}
            onBack={() => setWriting(false)}
            onSaved={(made, chosen) => {
              setId(made)
              setCue(chosen)
              setWriting(false)
            }}
          />
        </Step>
      </Sheet>
    )
  }
  if (!challenge) {
    return (
      <Sheet title={t('Swap “{title}”', { title: tr(old.challenge.title) })} onClose={close}>
        <Step key="library">
          <p>{t('The days you’ve filled in stay, and the new card takes the rest of the week. The week still counts, but it earns no boon.')}</p>
          <Library plan={plan} onPick={setId} onOwn={() => setWriting(true)} />
        </Step>
      </Sheet>
    )
  }
  return (
    <Sheet title={tr(challenge.title)} onClose={close}>
      <Step key="amount">
        <AmountStep
          plan={plan}
          week={plan.thisMonday}
          challenge={challenge}
          initialCue={cue}
          onBack={() => setId(undefined)}
          onSwap={async (card) => {
            const kinds = engine.safetyKinds(plan.state, card, plan.at)
            if (!kinds.length) return swap(card)
            setAsked({ card, kinds })
          }}
        />
      </Step>
    </Sheet>
  )
}
