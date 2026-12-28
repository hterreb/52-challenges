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
import { inWords, restWord, weekday, whereTo } from '../today/format'
import { weekRange } from '../choose/text'
import { BADGES } from '../year/badges'
import './review.css'

const REFUSALS: Partial<Record<Refusal, string>> = {
  weekNotOver: 'This week isn’t over yet.',
  reviewChanged: 'Something changed in the meantime. Please look once more.',
  missingDecision: 'One card still needs an answer.',
  habitScoreNeeded: 'Pick a number from 1 to 5 first.',
  habitNotReady: 'It needs a 3 or more to be kept. You can give it more time.',
  needsSafetyCheck: 'That amount needs a safety check. Choose another amount, or finish this card and add it again.',
  fastTooLong: '12 hours is the longest overnight fast. Choose a shorter one.',
  notAllowed: 'We can’t save calorie or weight goals. Choose another amount.',
  invalidInput: 'Please give your own amount a few words.',
  unknownRun: 'That card has changed. Please answer again.',
}

const CANNOT_SAVE = 'That didn’t save. Please try again.'

const sentence = (reason: Refusal) => REFUSALS[reason] ?? CANNOT_SAVE

/** A refusal or storage error as a sentence, or undefined once it is saved. */
async function send(command: Parameters<typeof dispatch>[0]): Promise<string | undefined> {
  try {
    const result = await dispatch(command)
    return result.ok ? undefined : sentence(result.reason)
  } catch {
    return CANNOT_SAVE
  }
}

function stillCount(goodWeeks: number) {
  if (goodWeeks === 0) return ''
  if (goodWeeks === 1) return ' Your good week still counts.'
  return ` Your ${inWords(goodWeeks).toLowerCase()} good weeks still count.`
}

const plural = (n: number) => (n === 1 ? 'day' : 'days')

const RESULT = { full: 'Full week', covered: 'Week covered', short: 'Week not finished', empty: 'Week not finished', paused: 'Paused week' } as const

const BOONS_FULL = 'You’re holding four, the most you can. Use one whenever you like.'

/** 'Full week, one boon' */
const resultOf = (week: ReviewWeek) => `${RESULT[week.result]}${week.earnsBoon ? ', one boon' : ''}`

/** Days a week, as they will be: from their second week on some cards need fewer, whatever the amount (D40). */
const daysOf = ({ challenge, nextAmount }: CardView, amount: Amount) =>
  nextAmount.activeDays === challenge.thenDays ? challenge.thenDays : amount.activeDays

const latestOf = (item: ReviewItem) => item.weeks[item.weeks.length - 1]!

const listed = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)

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
  `${needed} ${card.challenge.workout ? (needed === 1 ? 'workout' : 'workouts') : `active ${plural(needed)}`}`

/** 'All 7 days done.' or '4 workouts and 3 rest days.' */
function fullWords(item: ReviewItem, week: ReviewWeek) {
  const free = 7 - week.needed
  if (!free) return 'All 7 days done.'
  const off = item.card.challenge.workout ? (free === 1 ? 'rest day' : 'rest days') : `${plural(free)} off`
  return `${activeWords(item, week)} and ${free} ${off}.`
}

/** One line about a single week. */
function headOf(item: ReviewItem, week: ReviewWeek) {
  switch (week.result) {
    case 'full':
      return `${fullWords(item, week)} ${week.earnsBoon ? 'A boon is yours when you finish here.' : 'It counts.'}`
    case 'covered':
      // The goal was reached around a pause (D28).
      if (week.pips.includes('paused')) return `${fullWords(item, week)} It counts. A week with a paused day earns no boon.`
      return 'Week covered. It counts.'
    case 'empty':
      return 'Nothing checked in.'
    case 'paused':
      return 'Paused. Nothing counts against you.'
    case 'short':
      if (week.count >= week.needed) return `${activeWords(item, week)} done. The other days are open.`
      return `${week.count} of ${week.needed} ${plural(week.needed)} done.`
  }
}

/** A week in a list of several. */
function rowWords({ result, count, needed, earnsBoon }: ReviewWeek) {
  const words = result === 'short' ? `${count} of ${needed} ${plural(needed)}` : result === 'empty' ? 'Empty: nothing checked in' : result === 'paused' ? 'Paused' : RESULT[result]
  return `${words}${earnsBoon ? ', one boon' : ''}`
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
  const off = restWord(card).toLowerCase()
  const offs = workout ? 'rest days' : 'days off'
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
        {`${activeWords(item, latestOf(item))} done. `}
        {`${listed(days.map((d) => weekday(d.date)))} ${one ? 'is' : 'are'} open.`}
      </p>
      <Notice
        title={one ? `Was that a ${off}?` : `Were those ${offs}?`}
        actions={
          <>
            <Button variant="outline" disabled={busy} onClick={() => void fill()}>
              {one ? `Yes, a ${off}` : `Yes, ${offs}`}
            </Button>
            <Button variant="outline" disabled={busy} onClick={onPick}>
              Choose day by day
            </Button>
          </>
        }
      >
        {`Fill ${one ? 'it' : 'them'} in and ${latestOf(item).pips.includes('paused') ? 'the week counts' : 'it’s a full week'}.`}
      </Notice>
      <div className="ui-grow" />
      <Button variant="quiet" disabled={busy} onClick={onLeave}>
        {`Leave ${one ? 'it' : 'them'} open${item.decide ? '' : last ? ' and finish' : ' and go on'}`}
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
  const another = stack.length === 1 ? 'a second card' : 'a third card'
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
              <p><b>Four good weeks in a row: 28 days smoke-free.</b></p>
              <p>The NHS says this makes stopping for good five times more likely.</p>
            </>
          )}
          {!several && !item.smokeFree && <p>{headOf(item, latest)}</p>}
          {several && boons > 0 && <p>{boons === 1 ? 'A boon is yours' : `${inWords(boons)} boons are yours`} when you finish here.</p>}
          {missedSomething && <p>Nothing is taken away.{stillCount(goodWeeksAfter)}</p>}
          {weeks.some((w) => w.boonsFull) && <p>{BOONS_FULL}</p>}
          {item.becomesSteady && <p>This one’s steady.{newest && ` You can add ${another}.`}</p>}
          {newest && goodWeeksAfter > card.goodWeeks && goodWeeksAfter === 3 && <p>One more good week and you can add a card.</p>}
          {item.suggestEightWeeks && <p>In one study, the benefits of meditation showed at eight weeks, not four.</p>}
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
      {!welcomed && kinds.includes('comeback') && <p>Good to have you back.</p>}
      <div className="rv-badges">
        <b>{kinds.length === 1 ? 'New badge' : 'New badges'}</b>
        {kinds.map((kind) => (
          <Badge key={kind}>{BADGES[kind].name}</Badge>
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
  return <Notice title={whereTo(next.makesRoom)}>{undecided ? `If ${title} carries on, it takes that place.` : `${title} carries on and takes its place ${today && next.week <= today.date ? 'this' : 'next'} week.`}</Notice>
}

/** Light, standard or your own amount. The days a week stay as the card sets them (D30). */
function AmountPicker({ item, onAnswer, onBack }: { item: ReviewItem; onAnswer: (answer: Answer) => void; onBack: () => void }) {
  const { card } = item
  const { challenge, nextAmount } = card
  const [choice, setChoice] = useState(card.nextLevel)
  const [text, setText] = useState(nextAmount.text)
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
      <ChoiceGroup legend="What comes next">
        {row('light', 'Light', describe(challenge.light))}
        {row('standard', 'Standard', describe(challenge.standard))}
        {row('own', 'Your own', 'Same days as the card')}
      </ChoiceGroup>
      {choice === 'own' && (
        <>
          <Field label="What will you do?" value={text} onChange={(e) => setText(e.target.value)} />
          {counts && (
            <Field
              label={unit ? `Goal (${unit})` : 'Goal'}
              type="number"
              inputMode="decimal"
              min={0}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
            />
          )}
        </>
      )}
      {missing && <p role="alert">Please write what you’ll do.</p>}
      <Button onClick={confirm}>Keep going with this</Button>
      <Button variant="quiet" onClick={onBack}>
        Back
      </Button>
    </>
  )
}

/** “Add next week’s card” or “Not yet” (D26). No answer means “Not yet”. */
function AddOffer({ next, running, add, onAdd }: { next: NextWeek; running: number; add: boolean; onAdd: (add: boolean) => void }) {
  const { challenge, amount } = next.card!
  const days = amount.activeDays === 7 ? 'every day' : `${amount.activeDays} ${plural(amount.activeDays)} a week`
  return (
    <ChoiceGroup legend={`There’s room for a ${running === 1 ? 'second' : 'third'} card`}>
      <ChoiceRow name="add" label="Add next week’s card" hint={`${challenge.title}, ${days}`} checked={add} onChange={() => onAdd(true)} />
      <ChoiceRow
        name="add"
        label="Not yet"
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
  const light = canLighten && row('light', 'Go lighter', card.challenge.light.text)
  const words: Record<Choice, string> = { keepGoing: 'Keep going', light: 'Go lighter', change: 'Make it lighter or harder', finish: 'Finish it' }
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
        {row('keepGoing', 'Keep going')}
        {several ? light : row('change', 'Make it lighter or harder')}
        {row('finish', 'Finish it', takesOver ? 'Next week’s card takes over' : undefined)}
      </ChoiceGroup>
      {next !== 'finish' && <RoomNote next={goesOn} title={card.challenge.title} />}
      {offer && <AddOffer next={offer} running={coming.running} add={coming.add} onAdd={coming.onAdd} />}
      <Button onClick={confirm}>{several || offer ? 'Done' : words[next]}</Button>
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
          <p><b>{`${card.challenge.title} is steady.`}</b>{` ${inWords(item.goodWeeksAfter)} good weeks.`}</p>
          {latestOf(item).boonsFull && <p>{BOONS_FULL}</p>}
        </>
      ) : several ? (
        <p>{`${inWords(item.weeks.length)} weeks to look back on, for ${card.challenge.title}.`}</p>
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
        <Button onClick={() => onAnswer()}>{last ? (several ? 'Close these weeks' : 'Close the week') : 'Next'}</Button>
      ) : changing ? (
        <AmountPicker item={item} onAnswer={answer} onBack={() => setChanging(false)} />
      ) : item.askHabit ? (
        <>
          <ScalePicker
            legend="“I do this without having to remember.”"
            max={5}
            value={score}
            onChange={setScore}
            lowLabel="Not at all"
            highLabel="Completely"
          />
          {score === undefined && <p className="ui-quiet">Pick a number to carry on.</p>}
          {score !== undefined && score >= 3 && <Button onClick={() => answer({ next: 'keep' })}>Keep it as a habit</Button>}
          {score !== undefined && (
            <Button variant={score >= 3 ? 'outline' : 'solid'} onClick={() => answer({ next: 'keepGoing' })}>
              Give it more time
            </Button>
          )}
          {score !== undefined && (
            <Button variant="quiet" onClick={change}>
              Make it lighter or harder
            </Button>
          )}
          <Button variant="quiet" onClick={() => answer({ next: 'finish' })}>
            Finish it
          </Button>
        </>
      ) : item.smokeFree ? (
        <>
          <Button onClick={() => answer({ next: 'keepGoing' })}>Keep going</Button>
          <Button variant="outline" onClick={() => answer({ next: 'finish' })}>
            Finish it
          </Button>
        </>
      ) : (
        <WhatNext
          item={item}
          goesOn={goesOn}
          coming={coming}
          title={steady ? `What’s next for ${card.challenge.title}?` : 'What’s next?'}
          onAnswer={(a, offered) => onAnswer({ ...a, ...(item.askHabit && a.next !== 'finish' && { habitScore }) }, offered)}
          onChange={change}
        />
      )}
    </>
  )
}

function nextWords(item: ReviewItem, answer: Answer | undefined) {
  if (!answer) return undefined
  if (answer.next === 'keep') return 'Kept as a habit'
  if (answer.next === 'finish') return 'Finish it'
  if (answer.ownAmount) return `Next: ${amountText({ ...answer.ownAmount, activeDays: daysOf(item.card, item.card.challenge.standard) })}`
  if (answer.level) return `Next: ${item.card.challenge[answer.level === 'light' ? 'light' : 'standard'].text}`
  return 'Keep going'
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
      <Sheet title="Your week" onClose={nav.close}>
        {today && !busy && <p>There’s nothing to look back on right now.</p>}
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
    const won = items.flatMap((i) => i.weeks).filter((w) => w.earnsBoon).length
    const closed = several ? 'Weeks closed.' : !won ? 'Week closed.' : `Full week. You earned ${won === 1 ? 'a boon' : `${inWords(won).toLowerCase()} boons`}.`
    nav.toast(kept ? 'This one’s kept. We’ll ask about it once a week.' : closed)
    nav.close()
  }

  /** Closes the review, with next week's card if the person added it. */
  const finish = async (all: Record<string, Answer>) => {
    const after = nextWith(all)
    const offered = after?.what === 'offer' ? after.card : undefined
    if (!add || !offered) return close(all)
    // Its safety check comes first (D24). The workout check only advises. Read afresh, because the answer may be a moment old.
    const { askSafety } = engine.todayView(await loadState(), now())
    const ask = askSafety.find((a) => a.startsOn === offered.week && a.challenge.id === offered.challenge.id)
    if (ask?.kinds.some((kind) => kind !== 'workout')) nav.open('safety', ask.runId)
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
    ? latestOf(item!).weekId > addDays(today.date, -7) ? 'This week' : 'Last week'
    : item?.askHabit
      ? `${inWords(item.goodWeeksAfter)} good weeks`
      : item?.smokeFree
        ? '28 days'
      : several
        ? 'Good to have you back'
        : item ? RESULT[latestOf(item).result] : 'Your week'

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
      {item && !single && <p className="ui-quiet">{`Card ${step + 1} of ${items.length}`}</p>}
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
                <b>{i.card.challenge.title}</b>
                {joinEmpty(i.weeks).map(([week, ...more]) => (
                  <span key={week!.weekId}>{more.length ? `${inWords(more.length + 1)} empty weeks` : resultOf(week!)}</span>
                ))}
                <span className="ui-quiet">{nextWords(i, answers[i.card.runId])}</span>
              </li>
            ))}
          </ul>
          <Badges kinds={newBadges} welcomed={several} />
          <RoomNote next={next} title={goingOn?.card.challenge.title ?? 'Your card'} />
          {next?.what === 'offer' && (
            <AddOffer next={next} running={today.cards.filter((c) => !c.leaving).length} add={add} onAdd={setAdd} />
          )}
          <div className="ui-grow" />
          {problem && <p role="alert">{problem}</p>}
          <Button disabled={busy} onClick={() => void finish(answers)}>
            {several ? 'Close these weeks' : 'Close the week'}
          </Button>
          <Button
            variant="quiet"
            onClick={() => {
              setProblem(undefined)
              setStep(0)
            }}
          >
            Change my answers
          </Button>
        </>
      )}
    </Sheet>
  )
}
