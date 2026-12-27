import type { TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { Screen, Sheet } from '../../ui'

export function ChooseScreen() {
  return <Screen title="Your card this week">{null}</Screen>
}

export function WaitingScreen(_props: { today: TodayView }) {
  return <Screen title="Your first week">{null}</Screen>
}

export function ChooseSheet(_props: { challengeId?: string }) {
  const { close } = useNav()
  return (
    <Sheet title="Add a card" onClose={close}>
      {null}
    </Sheet>
  )
}

export function OwnSheet(_props: { challengeId?: string }) {
  const { close } = useNav()
  return (
    <Sheet title="Write your own" onClose={close}>
      {null}
    </Sheet>
  )
}
