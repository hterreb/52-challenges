import type { TodayView } from '../../domain/types'
import { addDays } from '../../domain/engine/dates'
import { useNav } from '../../nav'
import { Button, Notice } from '../../ui'
import { inWords } from './format'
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
        title={weeks.length > 1 ? `${inWords(weeks.length)} weeks are ready` : thisWeek ? 'Your week is ready' : 'Last week is ready'}
        actions={
          <Button variant="outline" onClick={() => open('review')}>
            Look back
          </Button>
        }
      >
        Have a look when it suits you. Today counts either way.
      </Notice>
    </div>
  )
}
