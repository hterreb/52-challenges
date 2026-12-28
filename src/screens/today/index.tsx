import { useState } from 'react'
import { addDays } from '../../domain/engine/dates'
import { safetyChecks } from '../../domain/safety'
import type { CardView, TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { BoonBalance, Button, Card, CardStrip, GoodWeekTrack, Notice, Screen, Stack } from '../../ui'
import { SECOND_RELEASE } from '../../config'
import { OutingHint } from '../people'
import { useActions } from './actions'
import { CheckInControls } from './CheckInControls'
import { DetailForm } from './DetailForm'
import { DETAIL_LABELS } from '../cards/text'
import { inWords, longDate, restWord, weekday } from './format'
import { KeptChecks } from './KeptChecks'
import { loadClosed, saveClosed, saveTimer } from './local'
import { OpenDays, openDays } from './OpenDays'
import { ReviewEntry } from './ReviewEntry'
import { SafetyNotice } from './Safety'
import './today.css'

export { RunSheet } from './RunSheet'
export { KeptChecks } from './KeptChecks'
export { OpenDays, openDays } from './OpenDays'
export { ReviewEntry } from './ReviewEntry'
export { SafetyNotice, SafetySheet } from './Safety'

/** What is said under the front card: the check-in, or why there is none. */
function TodayActions({ card, today, closed, close }: {
  card: CardView
  today: TodayView
  closed: string[]
  close: (id: string, closed: boolean) => void
}) {
  const { open, toast } = useNav()
  const { run, checkIn } = useActions()
  const notToday = `notToday:${card.runId}:${today.date}`
  const details = (
    <Button variant="quiet" onClick={() => open('run', card.runId)}>
      Card details
    </Button>
  )

  if (card.doneToday) {
    const { text, person, rest } = card.todayCheckIn ?? {}
    return (
      <div className="ui-stackv">
        <p className="td-say">{rest ? restWord(card) : 'Done for today'}. See you tomorrow.</p>
        {person && <p className="td-say">{`With ${person}`}</p>}
        {text && <p className="td-written">{text}</p>}
        <div className="td-row">
          {card.canUndo && (
            <Button variant="quiet" onClick={() => run({ type: 'undoCheckIn', runId: card.runId, date: today.date }, 'Undone.')}>
              Undo
            </Button>
          )}
          {details}
        </div>
      </div>
    )
  }

  const rest = card.canRest && (
    <Button
      variant="quiet"
      onClick={async () => {
        const outcome = await checkIn(card, today.date, { rest: true })
        if (!outcome.ok) toast(outcome.message)
      }}
    >
      {restWord(card)}
    </Button>
  )
  const shut = !card.canRest && closed.includes(notToday)
  const reason = !card.joined
    ? 'This card starts on Monday.'
    : card.waitsForSafety
      ? 'Answer the safety question first. Then you can check in.'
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
          {rest}
          {details}
        </div>
      </div>
    )
  }

  return (
    <div className="ui-stackv">
      {card.detail && card.amount.asks && <p className="ui-quiet">{`${DETAIL_LABELS[card.amount.asks]}: ${card.detail}`}</p>}
      {card.amount.asks && !card.detail ? (
        <DetailForm card={card} kind={card.amount.asks} />
      ) : (
        <CheckInControls key={`${today.date}:${card.amount.text}`} card={card} date={today.date} />
      )}
      <div className="td-row">
        {rest || (
          <Button
            variant="quiet"
            onClick={() => {
              saveTimer(card.runId, undefined)
              close(notToday, true)
            }}
          >
            Not today
          </Button>
        )}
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

  const closeAll = (ids: string[], on: boolean) => {
    const next = [...closed.filter((c) => !ids.includes(c)), ...(on ? ids : [])]
    saveClosed(next)
    setClosed(next)
  }
  const close = (id: string, on: boolean) => closeAll([id], on)

  const paused = today.pause?.pause
  const front = today.cards.find((c) => c.runId === picked) ?? today.cards[0]
  // Newest first, so the oldest lies at the top of the pile.
  const older = today.cards.filter((c) => c !== front).reverse()

  const reminders = paused ? [] : today.cards.filter((c) => c.showSafetyReminder)
  // The review lists the days of the weeks before, so here are only the days since Monday.
  const monday = addDays(today.date, 1 - today.dayOfWeek)
  const dayId = (d: { card: CardView; date: string }) => `day:${d.card.runId}:${d.date}`
  const missed = paused
    ? []
    : openDays(front ? [front, ...older] : []).filter((d) => d.date >= monday && !closed.includes(dayId(d)))
  const lightId = `light:${today.weekIndex}`
  const heavy = today.suggestLightAfterPause && !today.askSafety.length && !closed.includes(lightId) && front && front.nextLevel !== 'light'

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
  if (heavy) {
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
        {front.lightCostsBoon && ' This week then earns no boon.'}
      </Notice>
    )
  }

  // A smaller card keeps the check-in on the first screen when something else needs the room.
  const crowded =
    older.length > 0 || missed.length > 0 || today.askSafety.length > 0 || today.review !== undefined || !!heavy || today.keptDue.length > 0 || today.bringBack.length > 0 ||
    (front !== undefined && !front.doneToday && (front.challenge.checkType !== 'tap' || front.amount.asks !== undefined))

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
      <SafetyNotice today={today} />
      <ReviewEntry today={today} />
      <div className="td-news">
        <OpenDays days={missed} today={today.date} onLeave={() => closeAll(missed.map(dayId), true)}>
          {news}
        </OpenDays>
      </div>
      {front && !missed.length && !today.review && <GoodWeekTrack goodWeeks={front.goodWeeks} />}
      <div className="ui-grow" />
      {paused ? (
        <Button onClick={() => run({ type: 'endPause' }, 'Good to have you back.')}>Come back early</Button>
      ) : (
        front && (
          <>
            <TodayActions key={front.runId} card={front} today={today} closed={closed} close={close} />
            {SECOND_RELEASE && <OutingHint challengeId={front.challenge.id} />}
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
