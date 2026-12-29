import type { TodayView } from '../../domain/types'
import { addDays } from '../../domain/engine/dates'
import { useNav } from '../../nav'
import { Button, Notice } from '../../ui'
import { inWords } from './format'
import { t } from '../../i18n'
import './today.css'

/** The way into the weekly review. It waits for as long as it takes, and today counts either way (D27). */
export function ReviewEntry({ today }: { today: TodayView }) {
  const { open } = useNav()
  if (!today.review) return null
  const { weeks } = today.review
  const thisWeek = weeks[0]! > addDays(today.date, -7)
  return (
    <div className="td-review">
      <Notice
        title={weeks.length > 1 ? t('{n} weeks are ready', { n: inWords(weeks.length) }) : thisWeek ? t('Your week is ready') : t('Last week is ready')}
        actions={
          <Button variant="outline" onClick={() => open('review')}>
            {t('Look back')}
          </Button>
        }
      >
        {t('Have a look when it suits you. Today counts either way.')}
      </Notice>
    </div>
  )
}
