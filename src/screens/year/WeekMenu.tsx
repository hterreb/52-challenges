/** What a long press on a week opens: keep, change or remove its card (D89). */
import { useState } from 'react'
import type { Command, LocalDate } from '../../domain/types'
import { useNav } from '../../nav'
import { countSwap } from '../../net'
import { Button, Sheet } from '../../ui'
import { send } from '../cards/text'
import { weekRange } from '../choose/text'
import { usePlan } from '../choose/usePlan'
import { keptLine } from '../choose/Week'
import { t, tr } from '../../i18n'

export function WeekMenu({ week }: { week: LocalDate }) {
  const { close, replace, toast } = useNav()
  const plan = usePlan()
  const [problem, setProblem] = useState<string>()
  if (!plan) return null
  const planned = plan.coming.find((w) => w.week === week)
  const challenge = planned?.challenge ?? (week === plan.thisMonday ? plan.today.cards.find((c) => c.canSwap)?.challenge : undefined)
  const no = plan.weekNo(week)

  const act = async (command: Command, done: string) => {
    const failed = await send(command)
    setProblem(failed)
    if (failed) return false
    toast(done)
    close()
    return true
  }
  const remove = async () => {
    const { id, title } = challenge!
    if (await act({ type: 'swapWeek', week, remove: true }, t('{title} is out of week {week}.', { title: tr(title), week: no }))) void countSwap(id).catch(() => {})
  }

  return (
    <Sheet small title={challenge ? tr(challenge.title) : t('Week {no}', { no })} onClose={close}>
      <p>{t('Week {week} · {dates}', { week: no, dates: weekRange(week) })}</p>
      {problem && <p role="alert">{problem}</p>}
      <div className="ui-stackv">
        {planned?.canChange && !planned.chosen && (
          <Button onClick={() => void act({ type: 'keepWeek', week }, keptLine(planned.challenge.title, no))}>{t('Keep this card')}</Button>
        )}
        <Button variant="outline" onClick={() => replace('week', week)}>
          {t('Change it')}
        </Button>
        {challenge && (
          <>
            <Button variant="outline" onClick={() => void remove()}>
              {t('Remove it from this week')}
            </Button>
            <p className="ui-quiet">{t('Another recommended card takes its place.')}</p>
          </>
        )}
      </div>
    </Sheet>
  )
}
