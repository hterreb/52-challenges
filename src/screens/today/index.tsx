import { useState } from 'react'
import { safetyChecks } from '../../domain/safety'
import type { CardView, TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { BoonBalance, Button, Card, CardStrip, GoodWeekTrack, Notice, Screen, Stack } from '../../ui'
import { OutingHint } from '../people'
import { useActions } from './actions'
import { CheckInControls } from './CheckInControls'
import { inWords, longDate, weekday } from './format'
import { KeptChecks } from './KeptChecks'
import { loadClosed, saveClosed, saveTimer } from './local'
import './today.css'

export { CardSheet } from './CardSheet'
export { KeptChecks } from './KeptChecks'

const OUTINGS = ['lib:book-outing', 'lib:go-on-outing']

/** What is said under the front card: the check-in, or why there is none. */
function TodayActions({ card, today, closed, close }: {
  card: CardView
  today: TodayView
  closed: string[]
  close: (id: string, closed: boolean) => void
}) {
  const { open } = useNav()
  const { run } = useActions()
  const notToday = `notToday:${card.runId}:${today.date}`
  const details = (
    <Button variant="quiet" onClick={() => open('card', card.runId)}>
      Card details
    </Button>
  )

  if (card.doneToday) {
    const { text, person } = card.todayCheckIn ?? {}
    return (
      <div className="ui-stackv">
        <p className="td-say">Done for today. See you tomorrow.</p>
        {person && <p className="td-say">{`With ${person}`}</p>}
        {text && <p className="td-written">{text}</p>}
        <div className="td-row">
          <Button variant="quiet" onClick={() => run({ type: 'undoCheckIn', runId: card.runId, date: today.date }, 'Undone.')}>
            Undo
          </Button>
          {details}
        </div>
      </div>
    )
  }

  const shut = closed.includes(notToday)
  const reason = !card.joined
    ? 'This card starts next week.'
    : card.count >= card.needed
      ? `That’s all ${card.needed === 1 ? 'you need' : `${card.needed} days`} this week.`
      : card.opensAt
        ? `You can check in from ${card.opensAt}, once the day is mostly over.`
        : !card.canCheckIn
          ? 'Nothing to check in today.'
          : shut
            ? 'Closed for today. Tomorrow is a new one.'
            : undefined

  if (reason) {
    return (
      <div className="ui-stackv">
        <p className="td-say">{reason}</p>
        <div className="td-row">
          {shut && card.canCheckIn && (
            <Button variant="quiet" onClick={() => close(notToday, false)}>
              Open it again
            </Button>
          )}
          {details}
        </div>
      </div>
    )
  }

  return (
    <div className="ui-stackv">
      <CheckInControls key={`${today.date}:${card.amount.text}`} card={card} date={today.date} />
      <div className="td-row">
        <Button
          variant="quiet"
          onClick={() => {
            saveTimer(card.runId, undefined)
            close(notToday, true)
          }}
        >
          Not today
        </Button>
        {details}
      </div>
    </div>
  )
}

export function TodayScreen({ today }: { today: TodayView }) {
  const { open, toast } = useNav()
  const { run, checkIn } = useActions()
  const [picked, setPicked] = useState<string>()
  const [closed, setClosed] = useState(loadClosed)
  /** The yesterday that was just filled in, so that it can be undone. */
  const [filled, setFilled] = useState<{ runId: string; date: string }>()

  const close = (id: string, on: boolean) => {
    const next = [...closed.filter((c) => c !== id), ...(on ? [id] : [])]
    saveClosed(next)
    setClosed(next)
  }

  const paused = today.pause?.pause
  const front = today.cards.find((c) => c.runId === picked) ?? today.cards[0]
  // Newest first, so the oldest lies at the top of the pile.
  const older = today.cards.filter((c) => c !== front).reverse()

  const reminders = paused ? [] : today.cards.filter((c) => c.showSafetyReminder)
  const missed = (front ? [front, ...older] : []).find(
    (c) => c.yesterday && !closed.includes(`yesterday:${c.runId}:${c.yesterday.date}`),
  )
  const lightId = `light:${today.weekIndex}`
  const heavy = today.suggestLightAfterPause && !closed.includes(lightId) && front && front.nextLevel !== 'light'

  /** The strip's own check: done in one tap, whatever the type. */
  const stripCheck = async (card: CardView) => {
    if (card.doneToday) return void run({ type: 'undoCheckIn', runId: card.runId, date: today.date }, 'Undone.')
    const { checkType } = card.challenge
    const counted = checkType === 'atLeast' || checkType === 'atMost'
    const outcome = await checkIn(card, today.date, counted ? { value: card.amount.target } : {})
    if (!outcome.ok) toast(outcome.message)
  }

  // One piece of news at a time.
  let news = <KeptChecks today={today} />
  if (missed?.yesterday) {
    const { date, canCheckIn, canCover } = missed.yesterday
    news = (
      <Notice
        title="Yesterday is open"
        actions={
          <>
            {canCheckIn && (
              <Button
                variant="outline"
                onClick={async () => {
                  const outcome = await checkIn(missed, date, {}, true)
                  if (outcome.ok) setFilled({ runId: missed.runId, date })
                  else toast(outcome.message)
                }}
              >
                I did it
              </Button>
            )}
            {canCover && (
              <Button variant="outline" onClick={() => run({ type: 'coverDay', runId: missed.runId, date }, 'Covered. The day counts.')}>
                Use a boon
              </Button>
            )}
            <Button variant="outline" onClick={() => close(`yesterday:${missed.runId}:${date}`, true)}>
              Leave it
            </Button>
          </>
        }
      >
        {today.cards.length > 1 && `${missed.challenge.title}. `}
        {canCover ? 'Cover it with a boon, or leave it and carry on.' : 'If you did it, you can still say so until noon.'}
      </Notice>
    )
  } else if (filled) {
    news = (
      <Notice
        title="Yesterday is filled in"
        actions={
          <Button
            variant="outline"
            onClick={async () => {
              if (await run({ type: 'undoCheckIn', ...filled }, 'Undone.')) setFilled(undefined)
            }}
          >
            Undo yesterday
          </Button>
        }
      />
    )
  } else if (heavy) {
    news = (
      <Notice
        title="Good to have you back"
        actions={
          <>
            <Button variant="outline" onClick={() => run({ type: 'changeLevel', runId: front.runId, level: 'light' }, 'Light version it is.')}>
              Use the light version
            </Button>
            <Button variant="outline" onClick={() => close(lightId, true)}>
              Keep it as it is
            </Button>
          </>
        }
      >
        {`A lighter first week helps: ${front.challenge.light.text}.`}
        {front.lightNow && ' This week then earns no boon.'}
      </Notice>
    )
  }

  // A smaller card keeps the check-in on the first screen when something else needs the room.
  const crowded =
    older.length > 0 || missed !== undefined || filled !== undefined || !!heavy || today.keptDue.length > 0 ||
    (front !== undefined && !front.doneToday && front.challenge.checkType !== 'tap')

  return (
    <Screen title={paused ? 'Paused' : weekday(today.date)} right={<BoonBalance balance={today.boons} onClick={() => open('boons')} />}>
      {paused && (
        <p>
          {paused.backOn ? `Paused until ${longDate(paused.backOn)}.` : 'Paused for as long as you need.'} No reminders until then,
          and nothing counts against you.
        </p>
      )}
      {front && (
        <Stack>
          {older.map((card) => (
            <CardStrip key={card.runId} card={card} onSelect={() => setPicked(card.runId)} onCheck={() => stripCheck(card)} />
          ))}
          <Card key={front.runId} card={front} compact={crowded} paused={paused && { backOn: paused.backOn }} />
        </Stack>
      )}
      <div className="td-news">{news}</div>
      {front && !missed && <GoodWeekTrack goodWeeks={front.goodWeeks} />}
      <div className="ui-grow" />
      {paused ? (
        <Button onClick={() => run({ type: 'endPause' }, 'Good to have you back.')}>Come back early</Button>
      ) : (
        front && (
          <>
            {OUTINGS.includes(front.challenge.id) && <OutingHint challengeId={front.challenge.id} />}
            <TodayActions key={front.runId} card={front} today={today} closed={closed} close={close} />
            {front.challenge.safety === 'smoking' && <p className="ui-quiet td-say">{safetyChecks.smoking.limits[0]}</p>}
          </>
        )
      )}
      {reminders.map((card) => (
        <Notice
          key={card.runId}
          title="Please keep an eye out"
          actions={
            <Button variant="outline" onClick={() => open('support', 'alcohol')}>
              Find support near me
            </Button>
          }
        >
          {safetyChecks.alcohol.reminder}
        </Notice>
      ))}
      {!paused && today.canAddCard && (
        <Button variant="outline" onClick={() => open('choose')}>
          Add a card
        </Button>
      )}
      {!paused && today.goodWeeksToAdd !== undefined && (
        <p className="ui-quiet td-say">
          {inWords(today.goodWeeksToAdd)} more good {today.goodWeeksToAdd === 1 ? 'week' : 'weeks'} with{' '}
          {today.cards.length > 1 ? 'your newest card' : 'this card'} and you can add another.
        </p>
      )}
    </Screen>
  )
}
