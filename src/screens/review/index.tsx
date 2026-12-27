import { useState } from 'react'
import { engine } from '../../domain/engine'
import type {
  Amount, BadgeKind, DayCount, Refusal, ReviewDecision, ReviewItem, ReviewView, TodayView,
} from '../../domain/types'
import { useNav } from '../../nav'
import { dispatch, loadState, now } from '../../store'
import {
  Badge, BoonBalance, BoonSeal, Button, Card, ChoiceGroup, ChoiceRow, Field, Notice, ScalePicker, Screen, Sheet,
} from '../../ui'
import './review.css'

export const BADGE_NAMES: Record<BadgeKind, string> = {
  firstFullWeek: 'First full week',
  allSuits: 'All four suits',
  steady: 'Steady',
  kept: 'Kept',
  comeback: 'Comeback',
  firstOwn: 'First card of your own',
  weeks13: '13 weeks',
  weeks26: '26 weeks',
  weeks52: '52 weeks',
}

const REFUSALS: Partial<Record<Refusal, string>> = {
  weekNotOver: 'This week isn’t over yet.',
  missingDecision: 'One card still needs an answer.',
  habitScoreNeeded: 'Pick a number from 1 to 5 first.',
  habitNotReady: 'It needs a 3 or more to be kept. You can give it more time.',
  needsSafetyCheck: 'That amount needs a safety check. Choose another amount, or finish this card and add it again.',
  fastTooLong: '12 hours is the longest overnight fast. Choose a shorter one.',
  notAllowed: 'We can’t save calorie or weight goals. Choose another amount.',
  invalidInput: 'Please give your own amount a few words and a number of days.',
  unknownRun: 'That card has changed. Please answer again.',
  dayNotOpen: 'That day isn’t open any more.',
  tooLateForYesterday: 'It’s past noon, so yesterday is closed.',
  tooEarlyInDay: 'This one opens later today.',
  alreadyDone: 'That day is already done.',
  paused: 'That day is paused. Nothing counts against you.',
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

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']

function stillCount(goodWeeks: number) {
  if (goodWeeks === 0) return ''
  if (goodWeeks === 1) return ' Your good week still counts.'
  return ` Your ${WORDS[goodWeeks] ?? goodWeeks} good weeks still count.`
}

const plural = (n: number) => (n === 1 ? 'day' : 'days')

const RESULT = { full: 'Full week', covered: 'Week covered', short: 'Short week' } as const

/** What happened, then what is possible. */
function ResultNote({ item, items, held }: { item: ReviewItem; items: ReviewItem[]; held: boolean }) {
  const { card, result } = item
  const head =
    result === 'full'
      ? item.earnsBoon ? 'Full week. You earned a boon.' : 'Full week. It counts.'
      : result === 'covered'
        ? 'Week covered. It counts.'
        : `${card.count} of ${card.needed} ${plural(card.needed)} this week.`
  // Newest first: only the newest card decides whether another can join.
  const newest = items[0] === item && items.length < 3
  const another = items.length === 1 ? 'a second card' : 'a third card'
  return (
    <div className="rv-result">
      {held && <BoonSeal />}
      <div>
        <b>{head}</b>
        {result === 'short' && <p>Nothing is taken away.{stillCount(card.goodWeeks)}</p>}
        {item.boonsFull && <p>You’re holding four, the most you can. Use one whenever you like.</p>}
        {item.becomesSteady && <p>This one’s steady.{newest && ` You can add ${another}.`}</p>}
        {newest && result !== 'short' && item.goodWeeksAfter === 3 && <p>One more good week and you can add a card.</p>}
        {item.suggestEightWeeks && <p>In one study, the benefits of meditation showed at eight weeks, not four.</p>}
      </div>
    </div>
  )
}

function Badges({ kinds }: { kinds: BadgeKind[] }) {
  if (!kinds.length) return null
  return (
    <div className="rv-badges">
      {kinds.includes('comeback') && <p>Good to have you back.</p>}
      <p>
        <b>{kinds.length === 1 ? 'New badge' : 'New badges'}</b>
      </p>
      <div className="rv-badge-row">
        {kinds.map((kind) => (
          <Badge key={kind}>{BADGE_NAMES[kind]}</Badge>
        ))}
      </div>
    </div>
  )
}

type Answer = Omit<ReviewDecision, 'runId'>

/** Light, standard or your own. A good gratitude week puts “Once a week” first. */
function AmountPicker({ item, onAnswer, onBack }: { item: ReviewItem; onAnswer: (answer: Answer) => void; onBack: () => void }) {
  const { card, weeklyOption } = item
  const { challenge } = card
  const [choice, setChoice] = useState<'weekly' | 'light' | 'standard' | 'own'>(card.level)
  const [text, setText] = useState(card.amount.text)
  const [days, setDays] = useState<number>(card.amount.activeDays)
  const [target, setTarget] = useState(card.amount.target?.toString() ?? '')
  const [missing, setMissing] = useState(false)
  const counts = ['atLeast', 'atMost', 'timer'].includes(challenge.checkType)
  const unit = card.amount.unit ?? (challenge.checkType === 'timer' ? 'minutes' : undefined)
  const describe = (a: Amount) => `${a.text} · ${a.activeDays} ${plural(a.activeDays)} a week`
  const row = (value: typeof choice, label: string, hint?: string) => (
    <ChoiceRow name={`amount-${card.runId}`} label={label} hint={hint} checked={choice === value} onChange={() => setChoice(value)} />
  )

  const confirm = () => {
    if (choice === 'weekly') return onAnswer({ next: 'keepGoing', level: 'own', ownAmount: weeklyOption })
    if (choice !== 'own') return onAnswer({ next: 'keepGoing', level: choice })
    if (!text.trim()) return setMissing(true)
    onAnswer({
      next: 'keepGoing',
      level: 'own',
      ownAmount: {
        text: text.trim(),
        activeDays: days as DayCount,
        ...(counts && target !== '' && { target: Number(target), unit }),
      },
    })
  }

  return (
    <>
      <ChoiceGroup legend="From next week">
        {weeklyOption && row('weekly', 'Once a week', `${weeklyOption.text}. In research, once a week worked better than three times a week.`)}
        {row('light', 'Light', describe(challenge.light))}
        {row('standard', 'Standard', describe(challenge.standard))}
        {row('own', 'Your own')}
      </ChoiceGroup>
      {choice === 'own' && (
        <>
          <Field label="What will you do?" value={text} onChange={(e) => setText(e.target.value)} />
          <ScalePicker legend="Days a week" max={7} value={days} onChange={setDays} />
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

/** One card of the review: what happened and what comes next. */
function CardStep({ item, items, badges, onAnswer }: { item: ReviewItem; items: ReviewItem[]; badges: BadgeKind[]; onAnswer: (answer: Answer) => void }) {
  const { card } = item
  const { open } = useNav()
  const [changing, setChanging] = useState(false)
  const [score, setScore] = useState<number>()
  const [problem, setProblem] = useState<string>()
  const late = card.yesterday?.canCheckIn ? card.yesterday.date : undefined
  const habitScore = score as ReviewDecision['habitScore']
  const answer = (a: Answer) => onAnswer({ ...a, ...(item.askHabit && a.next !== 'finish' && { habitScore }) })
  const offerLight = item.suggestLight && card.level !== 'light'
  const change = () => setChanging(true)

  return (
    <>
      <div className={item.result === 'full' ? 'rv-turn' : undefined}>
        <Card card={card} compact sub={`${card.count} of ${card.needed} ${plural(card.needed)}`} />
      </div>
      <ResultNote item={item} items={items} held={item.earnsBoon} />
      <Badges kinds={badges} />
      {late && (
        <Notice
          title="Day 7 is still open"
          actions={[
            <Button
              key="did"
              variant="outline"
              onClick={async () => setProblem(await send({ type: 'checkIn', runId: card.runId, date: late }))}
            >
              I did it
            </Button>,
          ]}
        >
          If you did it yesterday, add it before you close the week. You have until noon.
        </Notice>
      )}
      {problem && <p role="alert">{problem}</p>}
      <div className="ui-grow" />
      {changing ? (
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
            Finish and get a new card
          </Button>
        </>
      ) : (
        <>
          {offerLight && (
            <>
              <p>Want the light version next? {card.challenge.light.text}.</p>
              <Button onClick={() => answer({ next: 'keepGoing', level: 'light' })}>Try the light version</Button>
            </>
          )}
          <Button variant={offerLight ? 'outline' : 'solid'} onClick={() => answer({ next: 'keepGoing' })}>
            Keep going
          </Button>
          <Button variant="outline" onClick={change}>
            Make it lighter or harder
          </Button>
          <Button variant="quiet" onClick={() => answer({ next: 'finish' })}>
            Finish and get a new card
          </Button>
        </>
      )}
      {!changing && card.coverable.length > 0 && item.result === 'short' && (
        <Button variant="quiet" onClick={() => open('boons')}>
          Cover a day with a boon
        </Button>
      )}
    </>
  )
}

function nextWords(item: ReviewItem, answer: Answer) {
  if (answer.next === 'keep') return 'Kept as a habit'
  if (answer.next === 'finish') return 'Finish and get a new card'
  if (answer.ownAmount) return `Next: ${answer.ownAmount.text}, ${answer.ownAmount.activeDays} ${plural(answer.ownAmount.activeDays)} a week`
  if (answer.level) return `Next: ${item.card.challenge[answer.level === 'light' ? 'light' : 'standard'].text}`
  return 'Keep going'
}

export function ReviewScreen({ today }: { today: TodayView }) {
  const review = today.review as ReviewView
  const { items, newBadges } = review
  const nav = useNav()
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, Answer>>({})
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState(false)

  const item = items[step]
  const single = items.length === 1

  const close = async (all: Record<string, Answer>) => {
    if (busy) return
    setBusy(true)
    const failed = await send({
      type: 'reviewWeek',
      decisions: items.map((i) => ({ runId: i.card.runId, ...all[i.card.runId]! })),
    })
    setBusy(false)
    setProblem(failed)
    if (failed) return
    const kept = items.some((i) => all[i.card.runId]!.next === 'keep')
    nav.toast(kept ? 'This one’s kept. We’ll ask about it once a week.' : 'Week closed.')
    // With no card left, Today already asks for a new one.
    const after = engine.todayView(await loadState(), now())
    if (!today.canAddCard && after.canAddCard && after.cards.length) nav.open('slot')
  }

  const onAnswer = (runId: string, answer: Answer) => {
    const all = { ...answers, [runId]: answer }
    setAnswers(all)
    setProblem(undefined)
    if (single) void close(all)
    else setStep(step + 1)
  }

  const earned = items.slice(0, step + 1).filter((i) => i.earnsBoon).length
  const title = !item
    ? 'Your week'
    : item.askHabit
      ? `${item.goodWeeksAfter} good weeks`
      : RESULT[item.result]

  return (
    <Screen
      title={title}
      right={
        <span key={earned} className={earned ? 'rv-drop' : undefined}>
          <BoonBalance balance={today.boons + earned} onClick={() => nav.open('boons')} />
        </span>
      }
    >
      {item ? (
        <>
          {!single && (
            <p className="ui-quiet">
              Card {step + 1} of {items.length}
            </p>
          )}
          <CardStep key={item.card.runId} item={item} items={items} badges={single ? newBadges : []} onAnswer={(a) => onAnswer(item.card.runId, a)} />
          {problem && <p role="alert">{problem}</p>}
        </>
      ) : (
        <>
          <ul className="rv-summary">
            {items.map((i) => (
              <li key={i.card.runId}>
                <b>{i.card.challenge.title}</b>
                <span>
                  {RESULT[i.result]}
                  {i.earnsBoon && ', one boon'}
                </span>
                <span className="ui-quiet">{nextWords(i, answers[i.card.runId]!)}</span>
              </li>
            ))}
          </ul>
          <Badges kinds={newBadges} />
          <div className="ui-grow" />
          {problem && <p role="alert">{problem}</p>}
          <Button disabled={busy} onClick={() => void close(answers)}>
            Close the week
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
    </Screen>
  )
}

/** Shown after a review that opened a slot. */
export function AddCardOffer() {
  const { close, open } = useNav()
  return (
    <Sheet title="Room for one more" onClose={close}>
      <p>Your newest card is steady. You can add another now, or whenever you like.</p>
      <div className="ui-grow" />
      <Button
        onClick={() => {
          // Closing goes through the history, so the next sheet waits for it.
          addEventListener('popstate', () => open('choose'), { once: true })
          close()
        }}
      >
        Add a card
      </Button>
      <Button variant="quiet" onClick={close}>
        Not now
      </Button>
    </Sheet>
  )
}
