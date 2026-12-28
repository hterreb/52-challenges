/** The last step of set-up (D23): all weeks are filled, so one tap keeps them. */
import { useNav } from '../../nav'
import { Button, Sheet } from '../../ui'
import { Rows } from '../choose/rows'
import { longDate, shortDate } from '../choose/text'
import { usePlan } from '../choose/usePlan'

export function PlanSheet() {
  const { close, open } = useNav()
  const plan = usePlan()
  // Set up on a Monday, the first card runs already and leads the list.
  const running =
    plan && !plan.year.coming.some((w) => w.week === plan.thisMonday) ? plan.today.cards.find((c) => c.canSwap) : undefined
  const cards = plan
    ? [
        ...(running ? [{ week: plan.thisMonday, challenge: running.challenge }] : []),
        ...plan.year.coming,
      ]
    : []

  return (
    <Sheet title="Plan your year" onClose={close}>
      <p>{`Every week to the end of ${plan?.year.year ?? 'the year'} has a card. Keep them, or tap any week to change it.`}</p>
      <Rows
        rows={cards.map(({ week, challenge }, i) => ({
          id: week,
          card: challenge,
          title: challenge.title,
          sub: `Week ${plan!.weekNo(week)} · ${i === 0 ? longDate(week) : shortDate(week)}`,
          onClick: () => open('week', week),
        }))}
      />
      <div className="ui-grow" />
      <div className="ch-foot">
        <Button onClick={close}>Use this plan</Button>
        <Button variant="quiet" onClick={() => open('own')}>
          Write your own card
        </Button>
      </div>
    </Sheet>
  )
}
