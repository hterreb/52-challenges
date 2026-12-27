import { useNav } from '../../nav'
import type { StorageProblem } from '../../store'
import { Screen, Sheet } from '../../ui'

export function StorageProblemScreen(_props: { problem: StorageProblem }) {
  return <Screen title="Your phone can’t save">{null}</Screen>
}

export function SettingsSheet() {
  const { close } = useNav()
  return (
    <Sheet title="Settings" onClose={close}>
      {null}
    </Sheet>
  )
}

export function SupportSheet() {
  const { close } = useNav()
  return (
    <Sheet title="Support" onClose={close}>
      {null}
    </Sheet>
  )
}

export function PrivacySheet() {
  const { close } = useNav()
  return (
    <Sheet title="Privacy" onClose={close}>
      {null}
    </Sheet>
  )
}
