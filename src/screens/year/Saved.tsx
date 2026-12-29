/** “Saved for later”: cards that made room. Nothing here is counted or dated (D25). */
import { useNav } from '../../nav'
import { useYear } from '../../store'
import { Sheet } from '../../ui'
import { amountText } from '../cards/text'
import { Rows } from '../choose/rows'
import { t, tr } from '../../i18n'

export function SavedSheet() {
  const { close, open } = useNav()
  const saved = useYear()?.saved
  return (
    <Sheet title={t('Saved for later')} onClose={close}>
      {saved &&
        (saved.length === 0 ? (
          <p>{t('Nothing is waiting.')}</p>
        ) : (
          <>
            <p>{t('These made room for something else. They fill empty weeks first, or you can place one yourself.')}</p>
            <Rows
              rows={saved.map(({ challenge, amount }) => ({
                id: challenge.id,
                card: challenge,
                title: tr(challenge.title),
                sub: amountText(amount),
                end: t('Put in a week'),
                onClick: () => open('choose', challenge.id),
              }))}
            />
          </>
        ))}
    </Sheet>
  )
}
