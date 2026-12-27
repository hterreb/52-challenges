import { useNav } from '../../nav'
import { Sheet } from '../../ui'

export function PeopleSheet() {
  const { close } = useNav()
  return (
    <Sheet title="People" onClose={close}>
      {null}
    </Sheet>
  )
}

export function OutingsSheet() {
  const { close } = useNav()
  return (
    <Sheet title="Outings" onClose={close}>
      {null}
    </Sheet>
  )
}

/** People to suggest for a check-in of the 'person' type. */
export function PersonSuggestion(_props: { challengeId: string; onPick(name: string): void }) {
  return null
}

/** Shown with “Book an outing” and “Go on an outing”. */
export function OutingHint(_props: { challengeId: string }) {
  return null
}
