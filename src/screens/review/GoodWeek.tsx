/** The small window after a good week: what it brought, and when another card fits (D83). */
import { useNav } from '../../nav'
import { useToday } from '../../store'
import { Sheet } from '../../ui'
import { inWords } from '../today/format'
import { t, tn, tr } from '../../i18n'

/** `param`: the good weeks and the boons they brought, such as '1:1'. */
export function GoodWeekSheet({ param }: { param: string }) {
  const { close } = useNav()
  const today = useToday()
  const [good, won] = param.split(':').map(Number) as [number, number]
  // The newest card decides when another can join.
  const newest = today?.cards.find((c) => !c.leaving)
  const more = today?.goodWeeksToAdd
  return (
    <Sheet small title={good === 1 ? t('That was a good week') : t('{n} good weeks', { n: inWords(good) })} onClose={close}>
      <p>{won ? tn(won, 'You earned a boon.', 'You earned {n} boons.', { n: inWords(won).toLowerCase() }) : t('It counts.')}</p>
      {newest && more && (
        <p>
          {tn(more, 'One more good week with {title}, and you can add another card.', '{n} more good weeks with {title}, and you can add another card.', {
            n: inWords(more), d: more, title: tr(newest.challenge.title),
          })}
        </p>
      )}
    </Sheet>
  )
}
