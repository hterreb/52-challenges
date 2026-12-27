import { useNav } from '../../nav'
import { Sheet } from '../../ui'

export function RemindersSheet() {
  const { close } = useNav()
  return (
    <Sheet title="Reminders" onClose={close}>
      {null}
    </Sheet>
  )
}

export function SyncSheet() {
  const { close } = useNav()
  return (
    <Sheet title="Private sync" onClose={close}>
      {null}
    </Sheet>
  )
}

export function UsageSheet() {
  const { close } = useNav()
  return (
    <Sheet title="Usage counts" onClose={close}>
      {null}
    </Sheet>
  )
}
