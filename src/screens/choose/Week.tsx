/** One week of the plan: swap, choose, move or hide its card (D23). */
import { useCallback, useState, type ReactNode } from 'react'
import { engine } from '../../domain/engine'
import type { CardView, Command, LocalDate, PlannedCard, Refusal } from '../../domain/types'
import { useNav } from '../../nav'
import { countSwap } from '../../net'
import { dispatch } from '../../store'
import { Button, CardStrip, Notice, Sheet } from '../../ui'
import { AmountStep } from './Amount'
import { Library } from './Library'
import { OwnForm } from './OwnForm'
import type { CueDraft } from './CuePicker'
import { preview } from './preview'
import { Rows } from './rows'
import { longDate, Refused, shortDate } from './text'
import { usePlan, type Plan } from './usePlan'

/** A new step is read out from its top. */
export function Step({ children }: { children: ReactNode }) {
  const focus = useCallback((el: HTMLDivElement | null) => el?.focus(), [])
  return (
    <div className="ch-step" ref={focus} tabIndex={-1}>
      {children}
    </div>
  )
}

export const putLine = (title: string, week: number, needsCheck: boolean) =>
  `${title} is in week ${week}.${needsCheck ? ' There’s a short safety check before its Monday.' : ''}`

type View = { name: 'week' } | { name: 'move' } | { name: 'library' } | { name: 'own' } | { name: 'amount'; id: string; cue?: CueDraft }

export function WeekSheet({ week }: { week: LocalDate }) {
  const { close, toast } = useNav()
  const plan = usePlan()
  const [view, setView] = useState<View>({ name: 'week' })

  if (!plan) return <Sheet title="Week" onClose={close}>{null}</Sheet>
  const planned = plan.coming.find((w) => w.week === week)
  const no = plan.weekNo(week)
  const back = () => setView({ name: 'week' })
  const picked = view.name === 'amount' ? engine.allChallenges(plan.state).find((c) => c.id === view.id) : undefined

  const title =
    view.name === 'move' && planned
      ? `Move ${planned.challenge.title}`
      : view.name === 'library'
        ? `Choose for week ${no}`
        : view.name === 'own'
          ? 'Write your own'
          : (picked?.title ?? `Week ${no}`)

  return (
    <Sheet title={title} onClose={close}>
      <Step key={view.name}>
        {view.name === 'week' && <Overview plan={plan} week={week} planned={planned} onView={setView} />}
        {view.name === 'move' && planned && <Move plan={plan} planned={planned} onBack={back} />}
        {view.name === 'library' && (
          <>
            <Library plan={plan} onPick={(id) => setView({ name: 'amount', id })} onOwn={() => setView({ name: 'own' })} />
            <Button variant="quiet" onClick={back}>
              Back
            </Button>
          </>
        )}
        {view.name === 'own' && (
          <OwnForm country={plan.state.settings.country} onSaved={(id, cue) => setView({ name: 'amount', id, cue })} />
        )}
        {view.name === 'amount' && picked && (
          <AmountStep
            plan={plan}
            week={week}
            challenge={picked}
            initialCue={view.cue}
            onBack={back}
            onDone={(needsCheck) => {
              toast(putLine(picked.title, no, needsCheck))
              back()
            }}
          />
        )}
      </Step>
    </Sheet>
  )
}

function Overview({ plan, week, planned, onView }: { plan: Plan; week: LocalDate; planned?: PlannedCard; onView: (view: View) => void }) {
  const { close, open } = useNav()
  const [hidden, setHidden] = useState<PlannedCard>()
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()
  const [busy, setBusy] = useState(false)
  // A card in its first week runs already, and can still be swapped (D23).
  const running = !planned && week === plan.thisMonday ? plan.today.cards.find((c) => c.canSwap) : undefined
  const canChange = planned ? planned.canChange : week > plan.thisMonday
  const card: CardView | undefined = planned ? preview(planned.challenge, planned.amount) : running
  const ask = plan.today.askSafety.find((a) => a.startsOn === week)

  const send = async (...commands: Command[]) => {
    setBusy(true)
    setProblem(undefined)
    try {
      for (const command of commands) {
        const result = await dispatch(command)
        if (!result.ok) {
          setProblem(result.reason)
          return false
        }
      }
      return true
    } catch {
      setProblem('notSaved')
      return false
    } finally {
      setBusy(false)
    }
  }

  const swap = async () => {
    if (!(await send({ type: 'swapWeek', week }))) return
    setHidden(undefined)
    void countSwap(card!.challenge.id).catch(() => {})
  }
  const hide = async () => {
    if (await send({ type: 'hideChallenge', challengeId: planned!.challenge.id })) setHidden(planned)
  }
  const undo = async ({ challenge, level, amount, cue, detail }: PlannedCard) => {
    const { text, target, unit } = amount
    const done = await send(
      { type: 'unhideChallenge', challengeId: challenge.id },
      { type: 'planCard', week, challengeId: challenge.id, level, ...(level === 'own' && { ownAmount: { text, target, unit } }), cue, detail },
    )
    if (done) setHidden(undefined)
  }

  return (
    <>
      <p className="ui-quiet">{`${week > plan.today.date ? 'Starts' : 'It started on'} ${longDate(week)}.`}</p>
      {hidden && (
        <Notice
          title={`${hidden.challenge.title} is hidden`}
          actions={
            <Button variant="outline" disabled={busy} onClick={() => undo(hidden)}>
              Undo
            </Button>
          }
        >
          Coming weeks have other cards now. You can also bring it back in Settings.
        </Notice>
      )}
      {card ? (
        <div className="ch-preview">
          <CardStrip card={card} />
          <p>{card.amount.text}</p>
        </div>
      ) : (
        <p>{canChange ? 'No card in this week yet.' : 'This week has started, so its card stays.'}</p>
      )}
      {planned?.paused && <p>Your pause covers this week, so this card moves on.</p>}
      {ask ? (
        <Notice
          title="There’s a short question before it starts"
          actions={
            <Button variant="outline" onClick={() => open('safety', ask.runId)}>
              Answer the safety question
            </Button>
          }
        />
      ) : (
        planned?.needsCheck && <p className="ui-quiet">There’s a short safety check before its Monday.</p>
      )}
      <div className="ui-grow" />
      {problem && <Refused reason={problem} country={plan.state.settings.country} />}
      <div className="ui-stackv">
        {(planned || running) && (
          <Button variant="outline" disabled={busy} onClick={swap}>
            Swap for another card
          </Button>
        )}
        {canChange && (
          <Button variant="outline" onClick={() => onView({ name: 'library' })}>
            Choose a card
          </Button>
        )}
        {canChange && planned && (
          <>
            <Button variant="outline" onClick={() => onView({ name: 'amount', id: planned.challenge.id })}>
              Amount and cue
            </Button>
            <Button variant="outline" onClick={() => onView({ name: 'move' })}>
              Move to another week
            </Button>
            <Button variant="quiet" disabled={busy} onClick={hide}>
              Hide this card for good
            </Button>
          </>
        )}
        <Button onClick={close}>Done</Button>
      </div>
    </>
  )
}

function Move({ plan, planned, onBack }: { plan: Plan; planned: PlannedCard; onBack: () => void }) {
  const { close, toast } = useNav()
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()

  const move = async (to: LocalDate) => {
    try {
      const result = await dispatch({ type: 'exchangeWeeks', weeks: [planned.week, to] })
      if (!result.ok) return setProblem(result.reason)
      toast(`${planned.challenge.title} is in week ${plan.weekNo(to)} now.`)
      close()
    } catch {
      setProblem('notSaved')
    }
  }

  return (
    <>
      <p>It changes places with the card in that week.</p>
      {problem && <Refused reason={problem} country={plan.state.settings.country} />}
      <Rows
        rows={plan.coming
          .filter((w) => w.canChange && w.week !== planned.week)
          .map((w) => ({
            id: w.week,
            suit: w.challenge.suit,
            title: w.challenge.title,
            sub: `Week ${plan.weekNo(w.week)} · ${shortDate(w.week)}`,
            onClick: () => void move(w.week),
          }))}
      />
      <div className="ui-grow" />
      <Button variant="quiet" onClick={onBack}>
        Back
      </Button>
    </>
  )
}
