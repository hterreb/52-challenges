/** What a long press on a week opens: keep or change its card, or get a random one (D90), also for an empty week (D93). */
import { useState } from 'react'
import { yearOf } from '../../domain/engine/dates'
import type { Command, LocalDate } from '../../domain/types'
import { useNav } from '../../nav'
import { useYear } from '../../store'
import { Button, Sheet } from '../../ui'
import { send } from '../cards/text'
import { weekRange } from '../choose/text'
import { usePlan } from '../choose/usePlan'
import { keptLine } from '../choose/Week'
import { t, tr } from '../../i18n'

export function WeekMenu({ week }: { week: LocalDate }) {
  const { close, replace, toast } = useNav()
  const plan = usePlan()
  const year = useYear(yearOf(week))
  const [problem, setProblem] = useState<string>()
  if (!plan || !year) return null
  const planned = plan.coming.find((w) => w.week === week)
  const challenge = planned?.challenge ?? (week === plan.thisMonday ? plan.today.cards.find((c) => c.canSwap)?.challenge : undefined)
  const no = plan.weekNo(week)

  const act = async (command: Command, done: string) => {
    const failed = await send(command)
    setProblem(failed)
    if (failed) return
    toast(done)
    close()
  }
  const recommend = () =>
    act({ type: 'swapWeek', week, remove: true }, challenge ? t('{title} is out of week {week}.', { title: tr(challenge.title), week: no }) : t('Week {week} has a recommended card now.', { week: no }))

  return (
    <Sheet small title={challenge ? tr(challenge.title) : t('Week {no}', { no })} onClose={close}>
      <p>{t('Week {week} · {dates}', { week: no, dates: weekRange(week) })}</p>
      {problem && <p role="alert">{problem}</p>}
      <div className="ui-stackv">
        {planned?.canChange && !planned.chosen && (
          <Button onClick={() => void act({ type: 'keepWeek', week }, keptLine(planned.challenge.title, no))}>{t('Keep this card')}</Button>
        )}
        <Button variant="outline" onClick={() => replace('week', week)}>
          {challenge ? t('Change it') : t('Choose a card')}
        </Button>
        <Button variant="outline" onClick={() => void recommend()}>
          {t('Recommend a random card')}
        </Button>
        {challenge ? (
          <p className="ui-quiet">{t('Another recommended card takes its place.')}</p>
        ) : (
          year.emptyWeeks > 0 && <p className="ui-quiet">{t('No new card is left for {year}, so one comes a second time.', { year: year.year })}</p>
        )}
      </div>
    </Sheet>
  )
}
