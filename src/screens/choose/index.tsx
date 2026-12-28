import { useState, type ReactNode } from 'react'
import type { TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { useAppState } from '../../store'
import { Button, Card, Screen, Sheet } from '../../ui'
import { Chooser } from './Chooser'
import type { CueDraft } from './CuePicker'
import { OwnForm } from './OwnForm'
import { longDate } from './text'
import './choose.css'

export function ChooseScreen() {
  return <Chooser title="Your card this week" frame={(title, children) => <Screen title={title}>{children}</Screen>} />
}

/** The planned card has not started yet. */
export function WaitingScreen({ today }: { today: TodayView }) {
  const { open } = useNav()
  return (
    <Screen title={today.weekIndex === 0 ? 'Your first week' : 'Your next week'}>
      {today.startsOn ? (
        <p>It starts on {longDate(today.startsOn)}. There’s nothing to check in until then.</p>
      ) : (
        <p>Your pause covers next week, so no card starts then. Your plan goes on after it.</p>
      )}
      {today.cards.map((card) => (
        <Card key={card.runId} card={card} compact />
      ))}
      {today.cards.length > 0 && (
        <Button variant="outline" onClick={() => open('choose')}>
          Change this card
        </Button>
      )}
    </Screen>
  )
}

export function ChooseSheet({ challengeId }: { challengeId?: string }) {
  const { close } = useNav()
  return (
    <Chooser
      title="Your card for next week"
      challengeId={challengeId}
      frame={(title, children) => (
        <Sheet title={title} onClose={close}>
          {children}
        </Sheet>
      )}
    />
  )
}

/** Writes a new card and offers it, or changes the card with `challengeId`. */
export function OwnSheet({ challengeId }: { challengeId?: string }) {
  const { close, toast } = useNav()
  const state = useAppState()
  const [saved, setSaved] = useState<{ id: string; cue: CueDraft }>()
  const old = state?.own.find((c) => c.id === challengeId && !c.deleted)

  const sheet = (title: string, children: ReactNode) => (
    <Sheet title={title} onClose={close}>
      {children}
    </Sheet>
  )
  if (saved) return <Chooser title="Your new card" challengeId={saved.id} initialCue={saved.cue} frame={sheet} />
  return sheet(
    challengeId ? 'Change your card' : 'Write your own',
    state &&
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
      )),
  )
}
