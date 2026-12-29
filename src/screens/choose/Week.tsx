/** One week of the plan: swap, choose, move or hide its card (D23). */
import { useState } from 'react'
import { engine } from '../../domain/engine'
import type { CardView, Challenge, Command, LocalDate, PlannedCard, Refusal, Restore } from '../../domain/types'
import { useNav } from '../../nav'
import { countSwap } from '../../net'
import { dispatch, now } from '../../store'
import { Button, Card, Notice, Sheet } from '../../ui'
import { AmountStep } from './Amount'
import { Library } from './Library'
import { OwnForm } from './OwnForm'
import type { CueDraft } from './CuePicker'
import { preview } from './preview'
import { Rows } from './rows'
import { longDate, Refused, shortDate, Step } from './text'
import { usePlan, type Plan } from './usePlan'
import { t, tr } from '../../i18n'

/** Said after “Keep this card” (D74). */
export const keptLine = (title: string, week: string) => t('{title} stays in week {week}.', { title: tr(title), week })

export const putLine = (title: string, week: string, needsCheck: boolean, started = false) =>
  [
    t('{title} is in week {week}.', { title: tr(title), week }),
    needsCheck && (started ? t('There’s a short safety check before your first check-in.') : t('There’s a short safety check before its Monday.')),
  ]
    .filter(Boolean)
    .join(' ')

type View = { name: 'week' } | { name: 'move' } | { name: 'library' } | { name: 'own' } | { name: 'amount'; id: string; cue?: CueDraft }

export function WeekSheet({ week }: { week: LocalDate }) {
  const { close, toast } = useNav()
  const plan = usePlan()
  const [view, setView] = useState<View>({ name: 'week' })

  if (!plan) return <Sheet title={t('Week')} onClose={close}>{null}</Sheet>
  const planned = plan.coming.find((w) => w.week === week)
  const no = plan.weekNo(week)
  const back = () => setView({ name: 'week' })
  const picked = view.name === 'amount' ? engine.allChallenges(plan.state).find((c) => c.id === view.id) : undefined

  const title =
    view.name === 'move' && planned
      ? t('Move {title}', { title: tr(planned.challenge.title) })
      : view.name === 'library'
        ? t('Choose for week {no}', { no })
        : view.name === 'own'
          ? t('Write your own')
          : ((picked && tr(picked.title)) ?? t('Week {no}', { no }))

  return (
    <Sheet title={title} onClose={close}>
      <Step key={view.name}>
        {view.name === 'week' && <Overview plan={plan} week={week} planned={planned} onView={setView} />}
        {view.name === 'move' && planned && <Move plan={plan} planned={planned} onBack={back} />}
        {view.name === 'library' && (
          <>
            <Library plan={plan} onPick={(id) => setView({ name: 'amount', id })} onOwn={() => setView({ name: 'own' })} />
            <Button variant="quiet" onClick={back}>
              {t('Back')}
            </Button>
          </>
        )}
        {view.name === 'own' && (
          <OwnForm
            country={plan.state.settings.country}
            onBack={() => setView({ name: 'library' })}
            onSaved={(id, cue) => setView({ name: 'amount', id, cue })}
          />
        )}
        {view.name === 'amount' && picked && (
          <AmountStep
            plan={plan}
            week={week}
            challenge={picked}
            initialCue={view.cue}
            onBack={back}
            onDone={(needsCheck) => {
              toast(putLine(picked.title, no, needsCheck, week === plan.thisMonday))
              back()
            }}
          />
        )}
      </Step>
    </Sheet>
  )
}

type Hidden = { challenge: Challenge; restore: Restore }

function Overview({ plan, week, planned, onView }: { plan: Plan; week: LocalDate; planned?: PlannedCard; onView: (view: View) => void }) {
  const { close, open, toast } = useNav()
  const [hidden, setHidden] = useState<Hidden>()
  const [problem, setProblem] = useState<Refusal | 'notSaved'>()
  const [busy, setBusy] = useState(false)
  // A card in its first week runs already. Until its first check-in, another card can take its place (D23).
  const running = !planned && week === plan.thisMonday ? plan.today.cards.find((c) => c.canSwap) : undefined
  const canChange = planned ? planned.canChange : week > plan.thisMonday
  const card: CardView | undefined = planned ? preview(planned.challenge, planned.amount, planned.cue) : running
  const ask = plan.today.askSafety.find((a) => a.startsOn === week)

  const send = async (command: Command) => {
    setBusy(true)
    setProblem(undefined)
    try {
      const result = await dispatch(command)
      if (!result.ok) setProblem(result.reason)
      return result.ok
    } catch {
      setProblem('notSaved')
      return false
    } finally {
      setBusy(false)
    }
  }

  const keep = async () => {
    if (!(await send({ type: 'keepWeek', week }))) return
    toast(keptLine(planned!.challenge.title, plan.weekNo(week)))
    close()
  }
  const swap = async () => {
    if (!(await send({ type: 'swapWeek', week }))) return
    setHidden(undefined)
    void countSwap(card!.challenge.id).catch(() => {})
  }
  const hide = async () => {
    // What the plan is now, for “Undo”.
    const { plan: weeks, saved } = engine.catchUp(plan.state, now())
    const { challenge } = planned!
    if (await send({ type: 'hideChallenge', challengeId: challenge.id })) setHidden({ challenge, restore: { plan: weeks, saved } })
  }
  const undo = async ({ challenge, restore }: Hidden) => {
    if (await send({ type: 'unhideChallenge', challengeId: challenge.id, restore })) setHidden(undefined)
  }

  return (
    <>
      <p className="ui-quiet">{week > plan.today.date ? t('Starts {date}.', { date: longDate(week) }) : t('It started on {date}.', { date: longDate(week) })}</p>
      {hidden && (
        <Notice
          title={t('{title} is hidden', { title: tr(hidden.challenge.title) })}
          actions={
            <Button variant="outline" disabled={busy} onClick={() => undo(hidden)}>
              {t('Undo')}
            </Button>
          }
        >
          {t('Coming weeks have other cards now. You can also bring it back in Settings.')}
        </Notice>
      )}
      {card ? (
        <Card card={card} compact />
      ) : (
        <p>{canChange ? t('No card in this week yet.') : t('This week has started, so its card stays.')}</p>
      )}
      {planned?.paused && <p>{t('Your pause covers this week, so this card moves on.')}</p>}
      {ask ? (
        <Notice
          title={t('There’s a short question before it starts')}
          actions={
            <Button variant="outline" onClick={() => open('safety', ask.runId)}>
              {t('Answer the safety question')}
            </Button>
          }
        />
      ) : (
        planned?.needsCheck && <p className="ui-quiet">{t('There’s a short safety check before its Monday.')}</p>
      )}
      <div className="ui-grow" />
      {problem && <Refused reason={problem} country={plan.state.settings.country} />}
      <div className="ui-stackv">
        {canChange && planned && !planned.chosen && (
          <Button disabled={busy} onClick={keep}>
            {t('Keep this card')}
          </Button>
        )}
        {(planned || running) && (
          <Button variant="outline" disabled={busy} onClick={swap}>
            {t('Swap for another card')}
          </Button>
        )}
        {(canChange || planned || running) && (
          <Button variant="outline" onClick={() => onView({ name: 'library' })}>
            {t('Choose a card')}
          </Button>
        )}
        {canChange && planned && (
          <>
            <Button variant="outline" onClick={() => onView({ name: 'amount', id: planned.challenge.id })}>
              {t('Amount and cue')}
            </Button>
            <Button variant="outline" onClick={() => onView({ name: 'move' })}>
              {t('Move to another week')}
            </Button>
            <Button variant="quiet" disabled={busy} onClick={hide}>
              {t('Hide this card for good')}
            </Button>
          </>
        )}
        <Button variant={canChange && planned && !planned.chosen ? 'quiet' : 'solid'} onClick={close}>
          {t('Done')}
        </Button>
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
      toast(t('{title} is in week {to} now.', { title: tr(planned.challenge.title), to: plan.weekNo(to) }))
      close()
    } catch {
      setProblem('notSaved')
    }
  }

  return (
    <>
      <p>{t('It changes places with the card in that week.')}</p>
      {problem && <Refused reason={problem} country={plan.state.settings.country} />}
      <Rows
        rows={plan.coming
          .filter((w) => w.canChange && w.week !== planned.week)
          .map((w) => ({
            id: w.week,
            card: w.challenge,
            title: tr(w.challenge.title),
            sub: t('Week {week} · {date}', { week: plan.weekNo(w.week), date: shortDate(w.week) }),
            onClick: () => void move(w.week),
          }))}
      />
      <div className="ui-grow" />
      <Button variant="quiet" onClick={onBack}>
        {t('Back')}
      </Button>
    </>
  )
}
