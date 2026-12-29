import { useState, type ReactNode } from 'react'
import { addDays } from '../../domain/engine/dates'
import type { CardView, Command, DayAction, LocalDate } from '../../domain/types'
import { useNav } from '../../nav'
import { useToday } from '../../store'
import { Button, Card, Notice, Sheet } from '../../ui'
import { useActions } from './actions'
import { inWords, longDate, restWord, weekday } from './format'
import { t, tr, type Text } from '../../i18n'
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
  date === addDays(today, -1) ? t('Yesterday') : date > addDays(today, -7) ? weekday(date) : longDate(date)
/** The same inside a sentence. */
const dayInside = (date: LocalDate, today: LocalDate) => dayName(date, today).replace(t('Yesterday'), t('yesterday'))

type Filled = { runId: string; date: LocalDate }

export const COVERED: Text = 'Covered. The day counts.'

/** What can be done about one day, as buttons. `onDone` gets the day if it can be undone: a cover stays. */
function DayChoices({ day, solid, onDone }: { day: OpenDay; solid?: boolean; onDone: (undo?: Filled) => void }) {
  const { run } = useActions()
  const { card, date, can } = day
  const to = { runId: card.runId, date }
  const choice = (action: DayAction, label: string, command: Command, done: string) =>
    can.includes(action) && (
      <Button
        key={action}
        variant={solid && action === 'checkIn' ? 'solid' : 'outline'}
        onClick={async () => {
          if (await run(command, done)) onDone(action === 'cover' ? undefined : to)
        }}
      >
        {label}
      </Button>
    )
  return (
    <>
      {choice('checkIn', t('I did it'), { type: 'checkIn', ...to }, t('Done.'))}
      {choice('rest', restWord(card), { type: 'checkIn', ...to, rest: true }, `${restWord(card)}.`)}
      {choice('cover', t('Use a boon'), { type: 'coverDay', ...to }, t(COVERED))}
    </>
  )
}

/** The notice right after a day was filled in, so that it can be taken back. */
function FilledIn({ filled, today, onUndone, next }: { filled: Filled; today: LocalDate; onUndone: () => void; next?: ReactNode }) {
  const { run } = useActions()
  return (
    <Notice
      title={t('{day} is filled in', { day: dayName(filled.date, today) })}
      actions={
        <>
          <Button
            variant="outline"
            onClick={async () => {
              if (await run({ type: 'undoCheckIn', ...filled }, t('Undone.'))) onUndone()
            }}
          >
            {t('Undo')}
          </Button>
          {next}
        </>
      }
    />
  )
}

/** One past day, asked about on its own (D47). `day` is the date and the run, as 'YYYY-MM-DD:run'. */
export function DaySheet({ day }: { day: string }) {
  const { close } = useNav()
  const today = useToday()
  const [filled, setFilled] = useState<Filled>()
  const date = day.slice(0, 10)
  const runId = day.slice(11)
  // A card that was stopped is in the review only.
  const cards = [...(today?.cards ?? []), ...(today?.review?.items.map((i) => i.card) ?? [])]
  const open = openDays(cards).find((d) => d.card.runId === runId && d.date === date)

  return (
    <Sheet title={today ? dayName(date, today.date) : t('A past day')} onClose={close}>
      {today && filled && (
        <>
          <FilledIn filled={filled} today={today.date} onUndone={() => setFilled(undefined)} />
          <div className="ui-grow" />
          <Button onClick={close}>{t('Done')}</Button>
        </>
      )}
      {today && !filled && (
        <>
          {open ? (
            <>
              <div className="td-tight">
                <Card card={open.card} compact />
              </div>
              <h3>{t('How was {day}?', { day: dayInside(date, today.date) })}</h3>
            </>
          ) : (
            <p>{t('That day is filled in already.')}</p>
          )}
          <div className="ui-grow" />
          {open && <DayChoices day={open} solid onDone={(undo) => (undo ? setFilled(undo) : close())} />}
          <Button variant="quiet" onClick={close}>
            {t('Back')}
          </Button>
        </>
      )}
    </Sheet>
  )
}

interface Props {
  days: OpenDay[]
  today: LocalDate
  /** “Leave it”. Without it the days are only offered, as in the review. */
  onLeave?: () => void
  /** Other news, shown once no day is open. */
  children?: ReactNode
}

/** One notice for every open day (D47): with one day its choices, with several the days to tap. */
export function OpenDays({ days, today, onLeave, children }: Props) {
  const { open } = useNav()
  const [shown, setShown] = useState(false)
  /** The day that was just filled in from here. */
  const [filled, setFilled] = useState<Filled>()
  const titled = new Set(days.map((d) => d.card.runId)).size > 1

  const leave = onLeave && (
    <Button key="leave" variant="quiet" onClick={onLeave}>
      {days.length > 1 ? t('Leave them') : t('Leave it')}
    </Button>
  )

  if (filled) {
    return (
      <>
        <FilledIn
          filled={filled}
          today={today}
          onUndone={() => setFilled(undefined)}
          next={
            days.length > 0 && (
              <Button variant="outline" onClick={() => setFilled(undefined)}>
                {t('Next')}
              </Button>
            )
          }
        />
        {/* The review does not wait until the app is opened again. */}
        {!days.length && children}
      </>
    )
  }

  const [day] = days
  if (!day) return children

  if (days.length === 1) {
    return (
      <Notice
        title={t('{day} is open', { day: dayName(day.date, today) })}
        actions={
          <>
            <DayChoices day={day} onDone={setFilled} />
            {leave}
          </>
        }
      >
        {titled && `${tr(day.card.challenge.title)}. `}
        {!day.can.includes('cover')
          ? t('If you did it, you can still say so.')
          : onLeave
            ? t('Cover it with a boon, or leave it and carry on.')
            : t('You can cover it with a boon.')}
      </Notice>
    )
  }

  // After a long break the days stay behind one button.
  const list = shown || days.length <= 4
  return (
    <Notice
      title={
        days.length === 2 && !titled
          ? t('{day} and {day2} are open', { day: dayName(days[0]!.date, today), day2: dayInside(days[1]!.date, today) })
          : t('{n} days are open', { n: inWords(days.length) })
      }
      actions={
        <>
          {list ? (
            days.map((d) => (
              <Button key={`${d.card.runId}:${d.date}`} variant="outline" onClick={() => open('day', `${d.date}:${d.card.runId}`)}>
                {`${dayName(d.date, today)}${titled ? `: ${tr(d.card.challenge.title)}` : ''}`}
              </Button>
            ))
          ) : (
            <Button variant="outline" onClick={() => setShown(true)}>
              {t('Show the days')}
            </Button>
          )}
          {leave}
        </>
      }
    >
      {list ? t('Tap a day to fill it in. There’s no hurry.') : t('You can still fill them in. There’s no hurry.')}
    </Notice>
  )
}
