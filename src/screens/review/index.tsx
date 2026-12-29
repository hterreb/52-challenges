import { useState } from 'react'
import { engine } from '../../domain/engine'
import type {
  Amount, BadgeKind, CardView, NextWeek, Refusal, ReviewDecision, ReviewItem, ReviewWeek, TodayView,
} from '../../domain/types'
import { addDays, mondayOf } from '../../domain/engine/dates'
import { useNav } from '../../nav'
import { dispatch, loadState, now, useAppState, useNow, useToday } from '../../store'
import {
  Badge, BoonBalance, BoonSeal, Button, Card, ChoiceGroup, ChoiceRow, Field, Notice, ScalePicker, Sheet, WeekPips,
} from '../../ui'
import { amountText } from '../cards/text'
import { OpenDays, openDays } from '../today'
import { inWords, weekday, whereTo } from '../today/format'
import { weekRange } from '../choose/text'
import { BADGES } from '../boons/badges'
import { t, tn, tr, type Text } from '../../i18n'
import './review.css'

export { GoodWeekSheet } from './GoodWeek'

const REFUSALS: Partial<Record<Refusal, Text>> = {
  weekNotOver: 'This week isn’t over yet.',
  reviewChanged: 'Something changed in the meantime. Please look once more.',
  missingDecision: 'One card still needs an answer.',
  habitScoreNeeded: 'Pick a number from 1 to 5 first.',
  habitNotReady: 'It needs a 3 or more to be kept. You can give it more time.',
  needsSafetyCheck: 'That amount needs a safety check. Choose another amount, or finish this card and add it again.',
  fastTooLong: 'A fast you write yourself can be 12 hours at most. Choose a shorter one.',
  notAllowed: 'We can’t save calorie or weight goals. Choose another amount.',
  invalidInput: 'Please give your own amount a few words.',
  unknownRun: 'That card has changed. Please answer again.',
}

const CANNOT_SAVE: Text = 'That didn’t save. Please try again.'

const sentence = (reason: Refusal) => t(REFUSALS[reason] ?? CANNOT_SAVE)

/** A refusal or storage error as a sentence, or undefined once it is saved. */
async function send(command: Parameters<typeof dispatch>[0]): Promise<string | undefined> {
  try {
    const result = await dispatch(command)
    return result.ok ? undefined : sentence(result.reason)
  } catch {
    return t(CANNOT_SAVE)
  }
}

function stillCount(goodWeeks: number) {
  if (goodWeeks === 0) return ''
  return ` ${tn(goodWeeks, 'Your good week still counts.', 'Your {n} good weeks still count.', { n: inWords(goodWeeks).toLowerCase() })}`
}

const RESULT = { full: 'Full week', covered: 'Week covered', short: 'Week not finished', empty: 'Week not finished', paused: 'Paused week' } satisfies Record<string, Text>

const BOONS_FULL: Text = 'You’re holding four, the most you can. Use one whenever you like.'

/** 'Full week, one boon' */
const resultOf = (week: ReviewWeek) => `${t(RESULT[week.result])}${week.earnsBoon ? `, ${t('one boon')}` : ''}`

/** Days a week, as they will be: from their second week on some cards need fewer, whatever the amount (D40). */
const daysOf = ({ challenge, nextAmount }: CardView, amount: Amount) =>
  nextAmount.activeDays === challenge.thenDays ? challenge.thenDays : amount.activeDays

const latestOf = (item: ReviewItem) => item.weeks[item.weeks.length - 1]!

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} ${t('and')} ${words.at(-1)}`)

/** Empty weeks that follow each other are told as one (D27). */
const joinEmpty = (weeks: ReviewWeek[]) =>
  weeks.reduce<ReviewWeek[][]>((all, week) => {
    const before = all.at(-1)
    if (before && week.result === 'empty' && before[0]!.result === 'empty') before.push(week)
    else all.push([week])
    return all
  }, [])

/** '4 workouts' or '1 active day' */
const activeWords = ({ card }: ReviewItem, { needed }: ReviewWeek) =>
  card.challenge.workout ? tn(needed, '1 workout', '{n} workouts') : tn(needed, '1 active day', '{n} active days')

/** 'All 7 days done.' or '4 workouts and 3 rest days.' */
function fullWords(item: ReviewItem, week: ReviewWeek) {
  const free = 7 - week.needed
  if (!free) return t('All 7 days done.')
  const off = item.card.challenge.workout ? tn(free, '1 rest day', '{n} rest days') : tn(free, '1 day off', '{n} days off')
  return `${activeWords(item, week)} ${t('and')} ${off}.`
}

/** One line about a single week. */
function headOf(item: ReviewItem, week: ReviewWeek) {
  switch (week.result) {
    case 'full':
      return `${fullWords(item, week)} ${week.earnsBoon ? t('A boon is yours when you finish here.') : t('It counts.')}`
    case 'covered':
      // The goal was reached around a pause (D28).
      if (week.pips.includes('paused')) return `${fullWords(item, week)} ${t('It counts. A week with a paused day earns no boon.')}`
      return t('Week covered. It counts.')
    case 'empty':
      return t('Nothing checked in.')
    case 'paused':
      return t('Paused. Nothing counts against you.')
    case 'short':
      if (week.count >= week.needed) return t('{days} done. The other days are open.', { days: activeWords(item, week) })
      return tn(week.needed, '{count} of 1 day done.', '{count} of {n} days done.', { count: week.count })
  }
}

/** A week in a list of several. */
function rowWords({ result, count, needed, earnsBoon }: ReviewWeek) {
  const words = result === 'short' ? tn(needed, '{count} of 1 day', '{count} of {n} days', { count }) : result === 'empty' ? t('Empty: nothing checked in') : result === 'paused' ? t('Paused') : t(RESULT[result])
  return `${words}${earnsBoon ? `, ${t('one boon')}` : ''}`
}

/** Days that would make a week full as rest days: enough active days, but not all seven checked in (D50). */
function restDaysOpen(item: ReviewItem) {
  const almost = new Set(item.weeks.filter((w) => w.count >= w.needed && (w.result === 'short' || w.result === 'paused')).map((w) => w.weekId))
  const days = openDays([item.card]).filter((d) => almost.has(mondayOf(d.date)) && d.can.includes('rest'))
  return days.length ? days : undefined
}

/** Asked before the result, because these days can still be filled in (D47). */
function RestQuestion({ item, days, last, onPick, onLeave }: {
  item: ReviewItem
  days: ReturnType<typeof openDays>
  last: boolean
  onPick: () => void
  onLeave: () => void
}) {
  const { toast } = useNav()
  const [busy, setBusy] = useState(false)
  const { card } = item
  const workout = card.challenge.workout
  const one = days.length === 1
  const counts = latestOf(item).pips.includes('paused')
  const fill = async () => {
    setBusy(true)
    for (const { date } of days) {
      const failed = await send({ type: 'checkIn', runId: card.runId, date, rest: true })
      if (failed) {
        toast(failed)
        break
      }
    }
    setBusy(false)
  }
  return (
    <>
      <div className="td-tight">
        <Card card={card} compact />
      </div>
      <p>
        {t('{days} done.', { days: activeWords(item, latestOf(item)) })}{' '}
        {t(one ? '{days} is open.' : '{days} are open.', { days: listed(days.map((d) => weekday(d.date))) })}
      </p>
      <Notice
        title={one ? t(workout ? 'Was that a rest day?' : 'Was that a day off?') : t(workout ? 'Were those rest days?' : 'Were those days off?')}
        actions={
          <>
            <Button variant="outline" disabled={busy} onClick={() => void fill()}>
              {one ? t(workout ? 'Yes, a rest day' : 'Yes, a day off') : t(workout ? 'Yes, rest days' : 'Yes, days off')}
            </Button>
            <Button variant="outline" disabled={busy} onClick={onPick}>
              {t('Choose day by day')}
            </Button>
          </>
        }
      >
        {one
          ? t(counts ? 'Fill it in and the week counts.' : 'Fill it in and it’s a full week.')
          : t(counts ? 'Fill them in and the week counts.' : 'Fill them in and it’s a full week.')}
      </Notice>
      <div className="ui-grow" />
      <Button variant="quiet" disabled={busy} onClick={onLeave}>
        {one
          ? t(item.decide ? 'Leave it open' : last ? 'Leave it open and finish' : 'Leave it open and go on')
          : t(item.decide ? 'Leave them open' : last ? 'Leave them open and finish' : 'Leave them open and go on')}
      </Button>
    </>
  )
}

/** What happened, then what is possible. */
function ResultNote({ item, today }: { item: ReviewItem; today: TodayView }) {
  const { card, weeks, goodWeeksAfter } = item
  const latest = latestOf(item)
  const several = weeks.length > 1
  // Newest first: only the newest card decides whether another can join.
  const stack = today.cards.filter((c) => !c.leaving)
  const newest = stack[0]?.runId === card.runId && stack.length < 3
  const boons = weeks.filter((w) => w.earnsBoon).length
  const missedSomething = weeks.some((w) => w.result === 'short' || w.result === 'empty')
  return (
    <>
      {several && (
        <ul className="rv-summary">
          {joinEmpty(weeks).map(([week, ...more]) => (
            <li key={week!.weekId}>
              {!more.length && <WeekPips card={card} pips={week!.pips} />}
              <b>{weekRange(week!.weekId, more.at(-1)?.weekId)}</b>
              <span className="ui-quiet">{rowWords(week!)}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="rv-result">
        {boons > 0 && <BoonSeal />}
        <div>
          {item.smokeFree && (
            <>
              <p><b>{t('Four good weeks in a row: 28 days smoke-free.')}</b></p>
              <p>{t('The NHS says this makes stopping for good five times more likely.')}</p>
            </>
          )}
          {!several && !item.smokeFree && <p>{headOf(item, latest)}</p>}
          {several && boons > 0 && <p>{tn(boons, 'A boon is yours when you finish here.', '{n} boons are yours when you finish here.', { n: inWords(boons) })}</p>}
          {missedSomething && <p>{t('Nothing is taken away.')}{stillCount(goodWeeksAfter)}</p>}
          {weeks.some((w) => w.boonsFull) && <p>{t(BOONS_FULL)}</p>}
          {item.becomesSteady && <p>{t('This one’s steady.')}{newest && ` ${stack.length === 1 ? t('You can add a second card.') : t('You can add a third card.')}`}</p>}
          {item.suggestEightWeeks && <p>{t('In one study, the benefits of meditation showed at eight weeks, not four.')}</p>}
        </div>
      </div>
    </>
  )
}

/** `welcomed`: the title says “Good to have you back” already. */
function Badges({ kinds, welcomed }: { kinds: BadgeKind[]; welcomed: boolean }) {
  if (!kinds.length) return null
  return (
    <>
      {!welcomed && kinds.includes('comeback') && <p>{t('Good to have you back.')}</p>}
      <div className="rv-badges">
        <b>{kinds.length === 1 ? t('New badge') : t('New badges')}</b>
        {kinds.map((kind) => (
          <Badge key={kind}>{t(BADGES[kind].name)}</Badge>
        ))}
      </div>
    </>
  )
}

type Answer = Omit<ReviewDecision, 'runId'>

/** Which planned card has to make room, said before the person decides (D25), and only the first time it moves on (D55). */
function RoomNote({ next, title, undecided }: { next?: NextWeek; title: string; undecided?: boolean }) {
  const today = useToday()
  if (next?.what !== 'makesRoom' || !next.makesRoom || next.toldBefore) return null
  return <Notice title={whereTo(next.makesRoom)}>{undecided ? t('If {title} carries on, it takes that place.', { title: tr(title) }) : t(today && next.week <= today.date ? '{title} carries on and takes its place this week.' : '{title} carries on and takes its place next week.', { title: tr(title) })}</Notice>
}

/** Light, standard or your own amount. The days a week stay as the card sets them (D30). */
function AmountPicker({ item, onAnswer, onBack }: { item: ReviewItem; onAnswer: (answer: Answer) => void; onBack: () => void }) {
  const { card } = item
  const { challenge, nextAmount } = card
  const [choice, setChoice] = useState(card.nextLevel)
  const [text, setText] = useState(tr(nextAmount.text))
  const [target, setTarget] = useState(nextAmount.target?.toString() ?? '')
  const [missing, setMissing] = useState(false)
  const counts = ['atLeast', 'atMost', 'timer'].includes(challenge.checkType)
  const unit = nextAmount.unit ?? (challenge.checkType === 'timer' ? 'minutes' : undefined)
  const describe = (a: Amount) => amountText({ ...a, activeDays: daysOf(card, a) })
  const row = (value: typeof choice, label: string, hint?: string) => (
    <ChoiceRow name={`amount-${card.runId}`} label={label} hint={hint} checked={choice === value} onChange={() => setChoice(value)} />
  )

  const confirm = () => {
    if (choice !== 'own') return onAnswer({ next: 'keepGoing', level: choice })
    if (!text.trim()) return setMissing(true)
    onAnswer({
      next: 'keepGoing',
      level: 'own',
      ownAmount: {
        text: text.trim(),
        ...(counts && target !== '' && { target: Number(target), unit }),
      },
    })
  }

  return (
    <>
      <ChoiceGroup legend={t('What comes next')}>
        {row('light', t('Light'), describe(challenge.light))}
        {row('standard', t('Standard'), describe(challenge.standard))}
        {row('own', t('Your own'), t('Same days as the card'))}
      </ChoiceGroup>
      {choice === 'own' && (
        <>
          <Field label={t('What will you do?')} value={text} onChange={(e) => setText(e.target.value)} />
          {counts && (
            <Field
              label={unit ? t('Goal ({unit})', { unit: tr(unit) }) : t('Goal')}
              type="number"
              inputMode="decimal"
              min={0}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          )}
        </>
      )}
      {missing && <p role="alert">{t('Please write what you’ll do.')}</p>}
      <Button onClick={confirm}>{t('Keep going with this')}</Button>
      <Button variant="quiet" onClick={onBack}>
        {t('Back')}
      </Button>
    </>
  )
}

/** “Add next week’s card” or “Not yet” (D26). No answer means “Not yet”. */
function AddOffer({ next, running, add, onAdd }: { next: NextWeek; running: number; add: boolean; onAdd: (add: boolean) => void }) {
  const { challenge, amount } = next.card!
  const days = amount.activeDays === 7 ? t('every day') : tn(amount.activeDays, '{n} day a week', '{n} days a week')
  return (
    <ChoiceGroup legend={running === 1 ? t('There’s room for a second card') : t('There’s room for a third card')}>
      <ChoiceRow name="add" label={t('Add next week’s card')} hint={`${tr(challenge.title)}, ${days}`} checked={add} onChange={() => onAdd(true)} />
      <ChoiceRow
        name="add"
        label={t('Not yet')}
        hint={next.makesRoom && !next.toldBefore ? whereTo(next.makesRoom) : undefined}
        checked={!add}
        onChange={() => onAdd(false)}
      />
    </ChoiceGroup>
  )
}

/** What the review page of a card needs to know about next week. */
interface Coming {
  /** What Monday brings with this answer for the card. */
  after: (answer: Answer) => NextWeek | undefined
  /** Set if one card is reviewed: a free slot is offered on its own page. */
  single: boolean
  running: number
  add: boolean
  onAdd: (add: boolean) => void
}

type Choice = 'keepGoing' | 'light' | 'change' | 'finish'

/** “What’s next?”: one choice, and one button that says it. */
function WhatNext({ item, goesOn, coming, title, onAnswer, onChange }: {
  item: ReviewItem
  goesOn?: NextWeek
  coming: Coming
  title: string
  onAnswer: (answer: Answer, offered?: boolean) => void
  onChange: () => void
}) {
  const { card } = item
  const several = item.weeks.length > 1
  const canLighten = card.nextLevel !== 'light' && (several || item.suggestLight)
  const [next, setNext] = useState<Choice>(!several && canLighten ? 'light' : 'keepGoing')
  const row = (value: Choice, label: string, hint?: string) => (
    <ChoiceRow key={value} name={`next-${card.runId}`} label={label} hint={hint} checked={next === value} onChange={() => setNext(value)} />
  )
  const light = canLighten && row('light', t('Go lighter'), tr(card.challenge.light.text))
  const words: Record<Choice, string> = { keepGoing: t('Keep going'), light: t('Go lighter'), change: t('Make it lighter or harder'), finish: t('Finish it') }
  const answerOf = (choice: Choice): Answer => (choice === 'finish' ? { next: 'finish' } : { next: 'keepGoing', ...(choice === 'light' && { level: 'light' }) })
  // A planned card starts once this one is finished.
  const takesOver = ['starts', 'joins'].includes(coming.after(answerOf('finish'))?.what ?? '')
  const after = coming.single && next !== 'change' ? coming.after(answerOf(next)) : undefined
  const offer = after?.what === 'offer' ? after : undefined
  const confirm = () => {
    if (next === 'change') return onChange()
    onAnswer(answerOf(next), !!offer)
  }
  return (
    <>
      <ChoiceGroup legend={title}>
        {!several && light}
        {row('keepGoing', t('Keep going'))}
        {several ? light : row('change', t('Make it lighter or harder'))}
        {row('finish', t('Finish it'), takesOver ? t('Next week’s card takes over') : undefined)}
      </ChoiceGroup>
      {next !== 'finish' && <RoomNote next={goesOn} title={card.challenge.title} />}
      {offer && <AddOffer next={offer} running={coming.running} add={coming.add} onAdd={coming.onAdd} />}
      <Button onClick={confirm}>{several || offer ? t('Done') : words[next]}</Button>
    </>
  )
}

/** One card of the review: what happened and what comes next. */
function CardStep({ item, goesOn, coming, today, badges, left, last, onAnswer }: {
  item: ReviewItem
  goesOn?: NextWeek
  coming: Coming
  today: TodayView
  badges: BadgeKind[]
  /** The open days were asked about, and stay open. */
  left: boolean
  last: boolean
  onAnswer: (answer?: Answer, offered?: boolean) => void
}) {
  const { card } = item
  const [changing, setChanging] = useState(false)
  const [score, setScore] = useState<number>()
  const habitScore = score as ReviewDecision['habitScore']
  const answer = (a: Answer) => onAnswer({ ...a, ...(item.askHabit && a.next !== 'finish' && { habitScore }) })
  const change = () => setChanging(true)
  const several = item.weeks.length > 1
  // The note about the card that makes room takes its place from this card, so that the button stays on the first screen.
  const dense = goesOn?.what === 'makesRoom' && !goesOn.toldBefore
  // A steady card with a free slot: the guide gives the room to the two questions, not to the card.
  const steady = !several && item.decide && !item.askHabit && !item.smokeFree && !changing
    && goesOn?.what === 'offer' && item.goodWeeksAfter >= 4 && ['full', 'covered'].includes(latestOf(item).result)

  return (
    <>
      {steady ? (
        <>
          <p><b>{t('{title} is steady.', { title: tr(card.challenge.title) })}</b>{` ${t('{n} good weeks.', { n: inWords(item.goodWeeksAfter) })}`}</p>
          {latestOf(item).boonsFull && <p>{t(BOONS_FULL)}</p>}
        </>
      ) : several ? (
        <p>{t('{n} weeks to look back on, for {title}.', { n: inWords(item.weeks.length), title: tr(card.challenge.title) })}</p>
      ) : (
        <div className={`td-tight${dense ? ' td-dense' : ''}${latestOf(item).result === 'full' ? ' rv-turn' : ''}`}>
          <Card card={card} compact />
        </div>
      )}
      {!steady && <ResultNote item={item} today={today} />}
      <Badges kinds={badges} welcomed={several} />
      {!left && <OpenDays days={openDays([card])} today={today.date} />}
      {(changing || item.askHabit || item.smokeFree) && <RoomNote next={goesOn} title={card.challenge.title} undecided={!changing} />}
      <div className="ui-grow" />
      {!item.decide ? (
        <Button onClick={() => onAnswer()}>{last ? (several ? t('Close these weeks') : t('Close the week')) : t('Next')}</Button>
      ) : changing ? (
        <AmountPicker item={item} onAnswer={answer} onBack={() => setChanging(false)} />
      ) : item.askHabit ? (
        <>
          <ScalePicker
            legend={t('“I do this without having to remember.”')}
            max={5}
            value={score}
            onChange={setScore}
            lowLabel={t('Not at all')}
            highLabel={t('Completely')}
          />
          {score === undefined && <p className="ui-quiet">{t('Pick a number to carry on.')}</p>}
          {score !== undefined && score >= 3 && <Button onClick={() => answer({ next: 'keep' })}>{t('Keep it as a habit')}</Button>}
          {score !== undefined && (
            <Button variant={score >= 3 ? 'outline' : 'solid'} onClick={() => answer({ next: 'keepGoing' })}>
              {t('Give it more time')}
            </Button>
          )}
          {score !== undefined && (
            <Button variant="quiet" onClick={change}>
              {t('Make it lighter or harder')}
            </Button>
          )}
          <Button variant="quiet" onClick={() => answer({ next: 'finish' })}>
            {t('Finish it')}
          </Button>
        </>
      ) : item.smokeFree ? (
        <>
          <Button onClick={() => answer({ next: 'keepGoing' })}>{t('Keep going')}</Button>
          <Button variant="outline" onClick={() => answer({ next: 'finish' })}>
            {t('Finish it')}
          </Button>
        </>
      ) : (
        <WhatNext
          item={item}
          goesOn={goesOn}
          coming={coming}
          title={steady ? t('What’s next for {title}?', { title: tr(card.challenge.title) }) : t('What’s next?')}
          onAnswer={(a, offered) => onAnswer({ ...a, ...(item.askHabit && a.next !== 'finish' && { habitScore }) }, offered)}
          onChange={change}
        />
      )}
    </>
  )
}

function nextWords(item: ReviewItem, answer: Answer | undefined) {
  if (!answer) return undefined
  if (answer.next === 'keep') return t('Kept as a habit')
  if (answer.next === 'finish') return t('Finish it')
  if (answer.ownAmount) return t('Next: {text}', { text: amountText({ ...answer.ownAmount, activeDays: daysOf(item.card, item.card.challenge.standard) }) })
  if (answer.level) return t('Next: {text}', { text: tr(item.card.challenge[answer.level === 'light' ? 'light' : 'standard'].text) })
  return t('Keep going')
}

/** Every week that is over and not answered yet, card by card. The current week goes on behind it. */
export function ReviewSheet() {
  const nav = useNav()
  const today = useToday()
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [add, setAdd] = useState(false)
  const state = useAppState()
  const at = useNow()
  /** What to do about the open rest days of a card: fill them in one by one, or leave them. */
  const [rest, setRest] = useState<Record<string, 'pick' | 'leave'>>({})

  const review = today?.review
  if (!today || !state || !review) {
    return (
      <Sheet title={t('Your week')} onClose={nav.close}>
        {today && !busy && <p>{t('There’s nothing to look back on right now.')}</p>}
      </Sheet>
    )
  }
  const { items, newBadges, weeks } = review
  const item = items[step]
  const single = items.length === 1
  const several = weeks.length > 1

  const decisionsOf = (all: Record<string, Answer>) =>
    items.filter((i) => i.decide && all[i.card.runId]).map((i) => ({ runId: i.card.runId, ...all[i.card.runId]! }))
  /** What Monday brings with these answers. */
  const nextWith = (all: Record<string, Answer>) => engine.nextWeek(state, at, decisionsOf(all))

  const close = async (all: Record<string, Answer>, added?: string) => {
    if (busy) return
    setBusy(true)
    const decisions = decisionsOf(all)
    const failed = await send({ type: 'reviewWeek', weeks, decisions, ...(added && { add: added }) })
    if (failed) {
      setBusy(false)
      return setProblem(failed)
    }
    const kept = decisions.some((d) => d.next === 'keep')
    const done = items.flatMap((i) => i.weeks)
    const won = done.filter((w) => w.earnsBoon).length
    const good = new Set(done.filter((w) => w.result === 'full' || w.result === 'covered').map((w) => w.weekId)).size
    // Read afresh: the answers decide which card counts from now on.
    if (!kept && good && engine.todayView(await loadState(), now()).goodWeeksToAdd) return nav.replace('goodWeek', `${good}:${won}`)
    const closed = several ? t('Weeks closed.') : !won ? t('Week closed.') : tn(won, 'Full week. You earned a boon.', 'Full week. You earned {n} boons.', { n: inWords(won).toLowerCase() })
    nav.toast(kept ? t('This one’s kept. We’ll ask about it once a week.') : closed)
    nav.close()
  }

  /** Closes the review, with next week's card if the person added it. */
  const finish = async (all: Record<string, Answer>) => {
    const after = nextWith(all)
    const offered = after?.what === 'offer' ? after.card : undefined
    if (!add || !offered) return close(all)
    // Its safety check comes first (D24). Read afresh, because the answer may be a moment old.
    const { askSafety } = engine.todayView(await loadState(), now())
    const ask = askSafety.find((a) => a.startsOn === offered.week && a.challenge.id === offered.challenge.id)
    if (ask?.waits) nav.open('safety', ask.runId)
    else await close(all, offered.challenge.id)
  }

  /** `offered`: the card's own page showed the free slot, so there is nothing more to ask. */
  const onAnswer = (runId: string, answer?: Answer, offered?: boolean) => {
    const all = answer ? { ...answers, [runId]: answer } : answers
    setAnswers(all)
    setProblem(undefined)
    if (single && offered) void finish(all)
    else if (single && nextWith(all)?.what !== 'offer') void close(all)
    else setStep(step + 1)
  }

  // One card: said on its own page. Several: at the end, once every answer is known.
  const goesOn = item && single ? nextWith({ [item.card.runId]: { next: 'keepGoing' } }) : undefined
  const next = item ? undefined : nextWith(answers)
  const goingOn = items.find((i) => answers[i.card.runId]?.next === 'keepGoing')

  const earned = items.slice(0, step + 1).flatMap((i) => i.weeks).filter((w) => w.earnsBoon).length
  const restDays = item && !rest[item.card.runId] ? restDaysOpen(item) : undefined
  const title = restDays
    ? latestOf(item!).weekId > addDays(today.date, -7) ? t('This week') : t('Last week')
    : item?.askHabit
      ? t('{n} good weeks', { n: inWords(item.goodWeeksAfter) })
      : item?.smokeFree
        ? t('28 days')
      : several
        ? t('Good to have you back')
        : item ? t(RESULT[latestOf(item).result]) : t('Your week')

  return (
    <Sheet
      title={title}
      onClose={nav.close}
      right={
        <span key={earned} className={earned ? 'rv-drop' : undefined}>
          <BoonBalance balance={today.boons + earned} onClick={() => nav.open('boons')} />
        </span>
      }
    >
      {item && !single && <p className="ui-quiet">{t('Card {n} of {all}', { n: step + 1, all: items.length })}</p>}
      {item && restDays ? (
        <>
          <RestQuestion
            key={item.card.runId}
            item={item}
            days={restDays}
            last={single}
            onPick={() => setRest({ ...rest, [item.card.runId]: 'pick' })}
            // A card that goes on is asked what comes next. A stopped one has nothing more to say.
            onLeave={() => (item.decide ? setRest({ ...rest, [item.card.runId]: 'leave' }) : onAnswer(item.card.runId))}
          />
          {problem && <p role="alert">{problem}</p>}
        </>
      ) : item ? (
        <>
          <CardStep
            key={item.card.runId}
            item={item}
            goesOn={goesOn}
            coming={{
              after: (a) => nextWith({ ...answers, [item.card.runId]: a }),
              single,
              running: today.cards.filter((c) => !c.leaving).length,
              add,
              onAdd: setAdd,
            }}
            today={today}
            badges={single ? newBadges : []}
            left={rest[item.card.runId] === 'leave'}
            last={single}
            onAnswer={(a, offered) => onAnswer(item.card.runId, a, offered)}
          />
          {problem && <p role="alert">{problem}</p>}
        </>
      ) : (
        <>
          <ul className="rv-summary">
            {items.map((i) => (
              <li key={i.card.runId}>
                <b>{tr(i.card.challenge.title)}</b>
                {joinEmpty(i.weeks).map(([week, ...more]) => (
                  <span key={week!.weekId}>{more.length ? t('{n} empty weeks', { n: inWords(more.length + 1) }) : resultOf(week!)}</span>
                ))}
                <span className="ui-quiet">{nextWords(i, answers[i.card.runId])}</span>
              </li>
            ))}
          </ul>
          <Badges kinds={newBadges} welcomed={several} />
          <RoomNote next={next} title={goingOn?.card.challenge.title ?? t('Your card')} />
          {next?.what === 'offer' && (
            <AddOffer next={next} running={today.cards.filter((c) => !c.leaving).length} add={add} onAdd={setAdd} />
          )}
          <div className="ui-grow" />
          {problem && <p role="alert">{problem}</p>}
          <Button disabled={busy} onClick={() => void finish(answers)}>
            {several ? t('Close these weeks') : t('Close the week')}
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              setProblem(undefined)
              setStep(0)
            }}
          >
            {t('Change my answers')}
          </Button>
        </>
      )}
    </Sheet>
  )
}
