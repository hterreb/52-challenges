/** Says that a year has weeks without a card, and why (D93). Nothing if every week has one. */
import type { YearView } from '../../domain/types'
import { Notice } from '../../ui'
import { t, tn } from '../../i18n'

export function EmptyWeeks({ view: { emptyWeeks: n, year }, inSettings }: { view: YearView; inSettings?: boolean }) {
  if (!n) return null
  return (
    <Notice title={tn(n, 'One week of {year} has no card', '{n} weeks of {year} have no card', { year })}>
      {t('Each card comes only once a year, and not enough are left for every week.')}{' '}
      {!inSettings && t('Bring back topics or hidden cards in Settings, or choose a card for these weeks yourself.')}
    </Notice>
  )
}
