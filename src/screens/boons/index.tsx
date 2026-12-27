import { useNav } from '../../nav'
import { Sheet } from '../../ui'

export function BoonsSheet() {
  const { close } = useNav()
  return (
    <Sheet title="Your boons" onClose={close}>
      {null}
    </Sheet>
  )
}
