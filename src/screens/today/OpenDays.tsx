import { useState, type ReactNode } from 'react'
import { addDays } from '../../domain/engine/dates'
import type { CardView, Command, DayAction, LocalDate } from '../../domain/types'
import { Button, Notice } from '../../ui'
import { useActions } from './actions'
import { inWords, longDate, restWord, weekday } from './format'
import './today.css'

interface OpenDay {
  card: CardView
  date: LocalDate
  can: DayAction[]
}

/** The past days of these cards that nothing fills yet. */
export const openDays = (cards: CardView[]): OpenDay[] =>
  cards.flatMap((card) => card.pastDays.filter((d) => !d.can.includes('undo')).map((d) => ({ card, ...d })))

const dayName = (date: LocalDate, today: LocalDate) =>
  date === addDays(today, -1) ? 'Yesterday' : date > addDays(today, -7) ? weekday(date) : longDate(date)

interface Props {
  days: OpenDay[]
  today: LocalDate
  /** “Leave it”. Without it the days are only offered, as in the review. */
  onLeave?: () => void
  /** Other news, shown while there is nothing to say about a day. */
  children?: ReactNode
}

/** One notice for every open day (D47): with one day its choices, with several first the days. */
export function OpenDays({ days, today, onLeave, children }: Props) {
  const { run } = useActions()
  const [picked, setPicked] = useState<string>()
  const [shown, setShown] = useState(false)
  /** The day that was just filled in, so that it can be undone. */
  const [filled, setFilled] = useState<{ runId: string; date: LocalDate }>()
  const keyOf = (d: OpenDay) => `${d.card.runId}:${d.date}`
  const several = days.length > 1
  const day = several ? days.find((d) => keyOf(d) === picked) : days[0]
  const titled = new Set(days.map((d) => d.card.runId)).size > 1

  const leave = onLeave && (
    <Button key="leave" variant="outline" onClick={onLeave}>
      {several ? 'Leave them' : 'Leave it'}
    </Button>
  )

  if (filled) {
    const name = dayName(filled.date, today)
    return (
      <Notice
        title={`${name} is filled in`}
        actions={
          <>
            <Button
              variant="outline"
              onClick={async () => {
                if (await run({ type: 'undoCheckIn', ...filled }, 'Undone.')) setFilled(undefined)
              }}
            >
              Undo
            </Button>
            {days.length > 0 && (
              <Button variant="outline" onClick={() => setFilled(undefined)}>
                Next
              </Button>
            )}
          </>
        }
      />
    )
  }

  if (day) {
    const { card, date, can } = day
    const to = { runId: card.runId, date }
    const choice = (action: DayAction, label: string, command: Command, done: string) =>
      can.includes(action) && (
        <Button
          key={action}
          variant="outline"
          onClick={async () => {
            if (!(await run(command, done))) return
            setPicked(undefined)
            // A cover stays, so only a check-in can be undone.
            setFilled(action === 'cover' ? undefined : to)
          }}
        >
          {label}
        </Button>
      )
    return (
      <Notice
        title={several ? `How was ${dayName(date, today)}?` : `${dayName(date, today)} is open`}
        actions={
          <>
            {choice('checkIn', 'I did it', { type: 'checkIn', ...to }, 'Done.')}
            {choice('rest', restWord(card), { type: 'checkIn', ...to, rest: true }, `${restWord(card)}.`)}
            {choice('cover', 'Use a boon', { type: 'coverDay', ...to }, 'Covered. The day counts.')}
            {several ? (
              <Button variant="outline" onClick={() => setPicked(undefined)}>
                Back
              </Button>
            ) : (
              leave
            )}
          </>
        }
      >
        {titled && `${card.challenge.title}. `}
        {!can.includes('cover')
          ? 'If you did it, you can still say so.'
          : onLeave
            ? 'Cover it with a boon, or leave it and carry on.'
            : 'You can cover it with a boon.'}
      </Notice>
    )
  }

  if (several) {
    // After a long break the days stay behind one button.
    const list = shown || days.length <= 4
    return (
      <Notice
        title={`${inWords(days.length)} days are open`}
        actions={
          <>
            {list ? (
              days.map((d) => (
                <Button key={keyOf(d)} variant="outline" onClick={() => setPicked(keyOf(d))}>
                  {`${dayName(d.date, today)}${titled ? `: ${d.card.challenge.title}` : ''}`}
                </Button>
              ))
            ) : (
              <Button variant="outline" onClick={() => setShown(true)}>
                Show the days
              </Button>
            )}
            {leave}
          </>
        }
      >
        {list ? 'Tap a day to fill it in. There’s no hurry.' : 'You can still fill them in. There’s no hurry.'}
      </Notice>
    )
  }
  return children
}
