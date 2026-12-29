import { useState } from 'react'
import { addDays } from '../../domain/engine/dates'
import { safetyChecks } from '../../domain/safety'
import type { CardView, TodayView } from '../../domain/types'
import { useNav } from '../../nav'
import { LONGEST_HOLIDAY } from '../../net/reminders'
import { BoonBalance, Button, Card, CardStrip, GoodWeekTrack, Notice, Screen, Stack } from '../../ui'
import { SECOND_RELEASE } from '../../config'
import { OutingHint } from '../people'
import { useActions } from './actions'
import { CheckInControls } from './CheckInControls'
import { DetailAsk } from './DetailForm'
import { DETAIL_LABELS } from '../cards/text'
import { inWords, longDate, restWord, restWords, weekday, whereTo } from './format'
import { KeptChecks } from './KeptChecks'
import { loadClosed, saveClosed } from './local'
import { OpenDays, openDays } from './OpenDays'
import { ReviewEntry } from './ReviewEntry'
import { SafetyNotice } from './Safety'
import { t, tn, tr } from '../../i18n'
import './today.css'

export { RunSheet } from './RunSheet'
export { KeptChecks } from './KeptChecks'
export { DaySheet, OpenDays, openDays } from './OpenDays'
export { NotTodaySheet } from './NotToday'
export { ReviewEntry } from './ReviewEntry'
export { SafetyNotice, SafetySheet } from './Safety'

/** What is said under the front card: the check-in, or why there is none. */
function TodayActions({ card, today }: {
  card: CardView
  today: TodayView
}) {
  const { open, toast } = useNav()
  const { run, checkIn } = useActions()
  const details = (
    <Button variant="quiet" onClick={() => open('run', card.runId)}>
      {t('Card details')}
    </Button>
  )

  if (card.doneToday) {
    const { text, person, rest } = card.todayCheckIn ?? {}
    return (
      <div className="ui-stackv">
        <p className="td-say">{rest ? restWord(card) : t('Done for today')}. {t('See you tomorrow.')}</p>
        {person && <p className="td-say">{t('With {person}', { person })}</p>}
        {text && <p className="td-written">{text}</p>}
        <div className="td-row">
          {card.canUndo && (
            <Button variant="quiet" onClick={() => run({ type: 'undoCheckIn', runId: card.runId, date: today.date }, t('Undone.'))}>
              {t('Undo')}
            </Button>
          )}
          {details}
        </div>
      </div>
    )
  }

  const rest = card.canRest && (
    <Button
      variant="outline"
      onClick={async () => {
        const outcome = await checkIn(card, today.date, { rest: true })
        if (!outcome.ok) toast(outcome.message)
      }}
    >
      {restWord(card)}
    </Button>
  )
  const restLine = card.joined && restWords(card)
  const reason = !card.joined
    ? t('This card starts on Monday.')
    : card.waitsForSafety
      ? t('Answer the safety question first. Then you can check in.')
      : card.opensAt
      ? t('You can check in from {opensAt}, once the day is mostly over.', { opensAt: card.opensAt })
        : !card.canCheckIn
          ? t('Nothing to check in today.')
          : undefined

  // The question is above, in the place of the news. Check-in follows once it is answered.
  if (card.joined && card.amount.asks && !card.detail) return details

  if (reason) {
    return (
      <div className="ui-stackv">
        <p className="td-say">{reason}</p>
        {restLine && <p className="ui-quiet td-say">{restLine}</p>}
        {rest}
        {details}
      </div>
    )
  }

  return (
    <div className="ui-stackv">
      {card.detail && card.amount.asks && <p className="ui-quiet td-say">{`${t(DETAIL_LABELS[card.amount.asks])}: ${card.detail}`}</p>}
      {restLine && <p className="ui-quiet td-say">{restLine}</p>}
      <CheckInControls key={`${today.date}:${card.amount.text}`} card={card} date={today.date} short={today.cards.length > 1} />
      <div className="td-row">
        {rest || (
          <Button variant="quiet" onClick={() => open('notToday', card.runId)}>
            {t('Not today')}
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

  const leave = (ids: string[]) => {
    const next = [...closed.filter((c) => !ids.includes(c)), ...ids]
    saveClosed(next)
    setClosed(next)
  }

  const paused = today.pause?.pause
  // The question of a running card comes first, because the card waits for it. The one for a planned card has time.
  const asksAgain = today.askSafety.some((a) => !a.startsOn || today.cards.some((c) => c.runId === a.runId))
  const front = today.cards.find((c) => c.runId === picked) ?? today.cards[0]
  // Newest first, so the oldest lies at the top of the pile.
  const older = today.cards.filter((c) => c !== front).reverse()

  // Not while its question is open: that holds the same signs.
  const reminders = paused ? [] : today.cards.filter((c) => c.showSafetyReminder && !today.askSafety.some((a) => a.runId === c.runId))
  // The review lists the days of the weeks before, so here are only the days since Monday.
  const monday = addDays(today.date, 1 - today.dayOfWeek)
  const dayId = (d: { card: CardView; date: string }) => `day:${d.card.runId}:${d.date}`
  const missed = paused
    ? []
    : openDays(front ? [front, ...older] : []).filter((d) => d.date >= monday && !closed.includes(dayId(d)))
  // The suggestion lasts seven days, so “Keep it as it is” holds for as long, over a Monday too.
  const lightId = `light:${today.date}`
  const lightClosed = closed.some((id) => id.startsWith('light:') && id.slice(6) > addDays(today.date, -7))
  const heavy = today.suggestLightAfterPause && !asksAgain && !lightClosed && front && front.nextLevel !== 'light'

  const asks = !paused && front?.joined && !front.doneToday && !front.detail ? front.amount.asks : undefined

  /** The strip's own check: done in one tap, whatever the type (D35). */
  const stripCheck = async (card: CardView) => {
    if (card.doneToday) return void run({ type: 'undoCheckIn', runId: card.runId, date: today.date }, t('Undone.'))
    const outcome = await checkIn(card, today.date)
    if (!outcome.ok) toast(outcome.message)
  }

  // The planned card that made room is named once: “OK” closes it for good (D54, D55).
  const roomId = `room:${monday}`
  const madeRoom = !paused && !today.madeRoom?.told && !closed.includes(roomId) ? today.madeRoom : undefined

  // One piece of news at a time, after the safety question and the open days: the review, the light version, the
  // question for a planned card, a kept habit, the card that made room.
  let news = today.askSafety.length ? <SafetyNotice today={today} /> : <KeptChecks today={today} />
  if (today.review) {
    news = <ReviewEntry today={today} />
  } else if (heavy) {
    news = (
      <Notice
        title={t('Good to have you back')}
        actions={
          <>
            <Button variant="outline" onClick={() => run({ type: 'changeLevel', runId: front.runId, level: 'light' }, t('Light version it is.'))}>
              {t('Go lighter')}
            </Button>
            <Button variant="outline" onClick={() => leave([lightId])}>
              {t('Keep it as it is')}
            </Button>
          </>
        }
      >
        {t('A lighter first week helps: {text}.', { text: tr(front.challenge.light.text) })}
        {front.lightCostsBoon && ' ' + t('This week then earns no boon.')}
      </Notice>
    )
  } else if (madeRoom && !today.askSafety.length && !today.keptDue.length) {
    news = (
      <Notice
        title={whereTo(madeRoom)}
        actions={
          <Button variant="outline" onClick={() => leave([roomId])}>
            {t('OK')}
          </Button>
        }
      >
        {t('It made room for something else this week.')}
      </Notice>
    )
  }

  // A smaller card keeps the check-in on the first screen when something else needs the room.
  const crowded =
    older.length > 0 || reminders.length > 0 || today.askSafety.length > 0 || missed.length > 0 || today.review !== undefined || !!heavy || !!madeRoom || today.keptDue.length > 0 || today.bringBack.length > 0 ||
    (front !== undefined && !front.doneToday && (front.challenge.checkType !== 'tap' || front.needed < 7 || front.amount.asks !== undefined))

  // A stack under a card with something to fill in, or with open days below it: its days go in one line.
  const dense = older.length > 0 && front !== undefined && !front.doneToday && (front.challenge.checkType !== 'tap' || missed.length > 0)

  return (
    <Screen title={paused ? t('Paused') : weekday(today.date)} right={<BoonBalance balance={today.boons} onClick={() => open('boons')} />}>
      {/* Above the card, so that it is seen without scrolling (D19). */}
      {reminders.map((card) => (
        <Notice
          key={card.runId}
          title={t('Please keep an eye out')}
          actions={
            <Button variant="outline" onClick={() => open('support', 'alcohol')}>
              {t('Find support near me')}
            </Button>
          }
        >
          {tr(safetyChecks.alcohol.reminder!)}
        </Notice>
      ))}
      {paused && (
        <p>
          {!paused.backOn
            ? t('Paused for as long as you need. No reminders until you come back, and nothing counts against you.')
            : paused.backOn > addDays(today.date, LONGEST_HOLIDAY)
              ? t('Paused until {date}. Reminders start again once you open the app after that, and nothing counts against you.', { date: longDate(paused.backOn) })
              : t('Paused until {date}. No reminders until then, and nothing counts against you.', { date: longDate(paused.backOn) })}
        </p>
      )}
      {front && (
        <div className={dense ? 'td-tight td-dense' : crowded ? 'td-tight' : undefined}>
          <Stack>
            {older.map((card) => (
              <CardStrip key={card.runId} card={card} onSelect={() => setPicked(card.runId)} onCheck={() => stripCheck(card)} />
            ))}
            <Card key={front.runId} card={front} compact={crowded} paused={paused && { backOn: paused.backOn }} />
          </Stack>
        </div>
      )}
      <div className="td-news">
        {asksAgain ? (
          <SafetyNotice today={today} />
        ) : asks ? (
          <DetailAsk key={front.runId} card={front} kind={asks} />
        ) : (
          <OpenDays days={missed} today={today.date} onLeave={() => leave(missed.map(dayId))}>
            {news}
          </OpenDays>
        )}
      </div>
      {front && !older.length && !missed.length && !today.review && !today.askSafety.length && !asks && <GoodWeekTrack goodWeeks={front.goodWeeks} />}
      <div className="ui-grow" />
      {paused ? (
        <Button variant="outline" onClick={() => run({ type: 'endPause' }, t('Good to have you back.'))}>
          {t('Come back early')}
        </Button>
      ) : (
        front && (
          <>
            <TodayActions key={front.runId} card={front} today={today} />
            {SECOND_RELEASE && <OutingHint challengeId={front.challenge.id} />}
            {front.challenge.safety === 'smoking' && <p className="ui-quiet td-say">{tr(safetyChecks.smoking.limits[0]!)}</p>}
          </>
        )
      )}
      {!paused && today.goodWeeksToAdd !== undefined && (
        <p className="ui-quiet td-say">
          {today.cards.length > 1
            ? tn(today.goodWeeksToAdd, 'One more good week with your newest card and you can add another.', '{n} more good weeks with your newest card and you can add another.', { n: inWords(today.goodWeeksToAdd), d: today.goodWeeksToAdd })
            : tn(today.goodWeeksToAdd, 'One more good week with this card and you can add another.', '{n} more good weeks with this card and you can add another.', { n: inWords(today.goodWeeksToAdd), d: today.goodWeeksToAdd })}
        </p>
      )}
    </Screen>
  )
}
