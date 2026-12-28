import { useState } from 'react'
import { engine, holidayCost } from '../../domain/engine'
import { addDays, isDate } from '../../domain/engine/dates'
import type { AppState, BoonsView, Command, LocalDate, Pause, ReduceResult, Refusal } from '../../domain/types'
import { useNav } from '../../nav'
import { dispatch, useAppState, useNow } from '../../store'
import { BoonRow, Button, ChoiceGroup, ChoiceRow, Field, Sheet } from '../../ui'
import { COVERED } from '../today/OpenDays'
import './boons.css'

/** 'Saturday 9 January', from a local calendar day. */
function longDay(date: LocalDate) {
  const [y, m, d] = date.split('-').map(Number)
  const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).formatToParts(new Date(y!, m! - 1, d))
  const get = (type: string) => parts.find((p) => p.type === type)?.value
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

const boonWord = (n: number) => (n === 1 ? '1 boon' : `${n} boons`)

const REFUSALS: Partial<Record<Refusal, string>> = {
  noBoons: 'You don’t hold enough boons for that. You earn one for every full week.',
  coverLimit: 'That’s as many days as boons can cover in this week.',
  cannotCover: 'Boons can’t cover a day for this one. A pause still works.',
  restDaysLeft: 'There’s still a day off left for that. It needs no boon.',
  alreadyDone: 'That day is already done.',
  dayNotOpen: 'That day isn’t open any more.',
  paused: 'Those dates overlap a pause you already have.',
  notPaused: 'There is no pause to end.',
  pauseTooLong: 'A holiday pause can be 14 days at most.',
  invalidDates: 'Those dates don’t work. Start today or later, come back after that, and leave a day between two holidays.',
  unknownRun: 'That card isn’t running any more.',
}

const CANNOT_SAVE = 'That didn’t save. Please try again.'

/** A refusal or storage error as a sentence, or undefined once it is saved. */
async function send(command: Command): Promise<string | undefined> {
  try {
    const result = await dispatch(command)
    return result.ok ? undefined : (REFUSALS[result.reason] ?? CANNOT_SAVE)
  } catch {
    return CANNOT_SAVE
  }
}

/** How many boons ending the pause now would give back (D28). */
function comesBack(state: AppState, at: Date) {
  const preview = engine.reduce(state, { type: 'endPause' }, at)
  if (!preview.ok) return 0
  return preview.changes.reduce((sum, c) => sum + (c.table === 'boons' ? ((c.record as { amount?: number }).amount ?? 0) : 0), 0)
}

function CurrentPause({ pause, today, solid, back }: { pause: Pause; today: LocalDate; solid: boolean; back: number }) {
  const { toast } = useNav()
  const returned = back > 0 ? ` ${boonWord(back)} ${back === 1 ? 'comes' : 'come'} back.` : ''
  const [problem, setProblem] = useState<string>()
  const begun = pause.from <= today
  const kind = pause.kind === 'holiday' ? 'Holiday pause' : 'Health pause'
  const until = pause.backOn ? ` until ${longDay(pause.backOn)}` : ''
  return (
    <section className="bn-pause" aria-label={kind}>
      <p>
        <b>{kind}</b>
      </p>
      <p>
        {begun
          ? `Paused${until}. Nothing counts against you.`
          : `Planned from ${longDay(pause.from)}${until}.`}
      </p>
      {back > 0 && <p>{begun ? `Come back now and ${boonWord(back)} ${back === 1 ? 'comes' : 'come'} back.` : `Cancel it and ${boonWord(back)} ${back === 1 ? 'comes' : 'come'} back.`}</p>}
      {problem && <p role="alert">{problem}</p>}
      <Button
        variant={solid ? 'solid' : 'outline'}
        onClick={async () => {
          const failed = await send({ type: 'endPause' })
          setProblem(failed)
          if (!failed) toast(`${begun ? 'Pause ended. Good to have you back.' : 'Pause cancelled.'}${returned}`)
        }}
      >
        {begun ? 'Come back early' : 'Cancel this pause'}
      </Button>
    </section>
  )
}

type Choice = { id: string; kind: 'cover'; runId: string; date: LocalDate } | { id: string; kind: 'swap' | 'restart'; runId: string } | { id: 'holiday' | 'health'; kind: 'holiday' | 'health' }

function Spend({ view, state, at, today }: { view: BoonsView; state: AppState; at: Date; today: LocalDate }) {
  const { close, replace, toast } = useNav()
  const covers: Choice[] = view.coverable.map((c) => ({ id: `${c.runId}:${c.date}`, kind: 'cover', runId: c.runId, date: c.date }))
  // One pause at a time: end or cancel it to plan another.
  const pauses: Choice[] = view.pause ? [] : [{ id: 'holiday', kind: 'holiday' }, { id: 'health', kind: 'health' }]
  const swaps: Choice[] = view.swappable.map((c) => ({ id: `swap:${c.runId}`, kind: 'swap', runId: c.runId }))
  const restarts: Choice[] = view.restartable.map((c) => ({ id: `restart:${c.runId}`, kind: 'restart', runId: c.runId }))
  const choices = [...covers, ...restarts, ...pauses, ...swaps]

  const [picked, setPicked] = useState<string>()
  const [from, setFrom] = useState(today)
  const [holidayBack, setHolidayBack] = useState(addDays(today, 7))
  const [healthBack, setHealthBack] = useState('')
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState(false)

  const choice = choices.find((c) => c.id === picked) ?? choices[0]
  if (!choice) return null

  const backOn = choice.kind === 'holiday' ? holidayBack : healthBack || undefined
  const isPause = choice.kind === 'holiday' || choice.kind === 'health'
  const command: Command | undefined =
    choice.kind === 'cover'
      ? { type: 'coverDay', runId: choice.runId, date: choice.date }
      : choice.kind === 'restart'
        ? { type: 'restartWeek', runId: choice.runId }
        : choice.kind === 'swap'
          ? undefined
          : { type: 'startPause', kind: choice.kind, from, backOn }

  // The engine's own answer, before anything is saved. The new card of a swap is chosen on its own sheet.
  const preview: ReduceResult = command
    ? engine.reduce(state, command, at)
    : view.balance > 0 ? { ok: true, changes: [] } : { ok: false, reason: 'noBoons' }
  const dated = isDate(from) && backOn !== undefined && isDate(backOn) && backOn > from
  const price = !isPause ? 1 : choice.kind === 'holiday' && dated ? holidayCost(from, backOn) : 0
  const paid = preview.ok
    ? -preview.changes.reduce((sum, c) => sum + (c.table === 'boons' ? (c.record as { amount?: number }).amount ?? 0 : 0), 0)
    : price

  // A day that is already checked in stays a day of the week, so the pause starts the day after.
  const planned = preview.ok ? (preview.changes.find((c) => c.table === 'pauses')?.record as Pause | undefined) : undefined

  const warning = preview.ok
    ? undefined
    : preview.reason === 'noBoons'
      ? `That needs ${boonWord(price)} and you hold ${view.balance || 'none'}. You earn one for every full week.`
      : (REFUSALS[preview.reason] ?? CANNOT_SAVE)

  const label =
    choice.kind === 'cover'
      ? 'Cover for 1 boon'
      : choice.kind === 'restart'
        ? 'Restart for 1 boon'
        : choice.kind === 'swap'
        ? 'Choose the new card'
        : choice.kind === 'health'
        ? 'Pause for free'
        : paid > 0
          ? `Pause for ${boonWord(paid)}`
          : 'Pause'

  const confirm = async () => {
    if (choice.kind === 'swap') return replace('swap', choice.runId)
    setBusy(true)
    const failed = await send(command!)
    setBusy(false)
    setProblem(failed)
    if (failed) return
    if (choice.kind === 'cover') return toast(COVERED)
    toast(choice.kind === 'restart' ? 'Your week starts again today.' : backOn ? `Paused until ${longDay(backOn)}. Nothing counts against you.` : 'Paused. Nothing counts against you.')
    close()
  }

  const row = (c: Choice, label: string, hint: string, cost: string) => (
    <ChoiceRow
      key={c.id}
      name="boon-use"
      label={label}
      hint={hint}
      cost={cost}
      checked={choice.id === c.id}
      onChange={() => {
        setPicked(c.id)
        setProblem(undefined)
      }}
    />
  )

  return (
    <>
      <ChoiceGroup legend="What would you like to do?" hideLegend>
        {view.coverable.map((c, i) =>
          row(covers[i]!, c.date === addDays(today, -1) ? 'Cover yesterday' : `Cover ${longDay(c.date)}`, c.title, '1 boon'),
        )}
        {view.restartable.map((c, i) => row(restarts[i]!, 'Restart this week', c.title, '1 boon'))}
        {pauses.length > 0 && row(pauses[0]!, 'Holiday pause', 'Up to 14 days, from any day', '1 per 7 days')}
        {pauses.length > 0 && row(pauses[1]!, 'Health pause', 'For illness or a hard time', 'Free')}
        {view.swappable.map((c, i) => row(swaps[i]!, `Swap “${c.title}”`, 'Another card takes the rest of this week', '1 boon'))}
      </ChoiceGroup>
      {choice.kind === 'restart' && (
        <p className="ui-quiet">
          The missed days stop counting. They use up your days off first, and the boon covers the others. From today on,
          every day counts. It can still be a good week, but it earns no boon.
        </p>
      )}
      {isPause && (
        <>
          <div className="bn-dates">
            <Field label="From" type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} />
            <Field
              label="Back on"
              type="date"
              min={from && addDays(from, 1)}
              value={choice.kind === 'holiday' ? holidayBack : healthBack}
              onChange={(e) => (choice.kind === 'holiday' ? setHolidayBack : setHealthBack)(e.target.value)}
              hint={choice.kind === 'health' ? 'Leave empty if you don’t know yet.' : undefined}
            />
          </div>
          {planned && planned.from !== from && <p>Today is already done, so the pause starts tomorrow.</p>}
          <p className="ui-quiet">
            Shows as paused. Paused days count as days off.
            {choice.kind === 'holiday' && ' With two boons, one comes back if you’re back in 7 days.'}
          </p>
        </>
      )}
      <div className="ui-grow" />
      {(problem ?? warning) && <p role="alert">{problem ?? warning}</p>}
      <Button disabled={busy || !preview.ok} onClick={() => void confirm()}>
        {label}
      </Button>
    </>
  )
}

export function BoonsSheet() {
  const { close } = useNav()
  const state = useAppState()
  const at = useNow()
  const view = state && engine.boonsView(state, at)
  const today = state && engine.todayView(state, at).date
  return (
    <Sheet title="Your boons" onClose={close}>
      {state && view && today && (
        <>
          <BoonRow balance={view.balance} max={view.max} />
          <p>You earn one for every full week, and can hold four.</p>
          {view.balance >= view.max && <p>You’re holding four, the most you can. Use one whenever you like.</p>}
          {view.pause && <CurrentPause pause={view.pause} today={today} solid={!view.coverable.length} back={comesBack(state, at)} />}
          {!view.coverable.length && !view.restartable.length && <p className="ui-quiet">No missed day needs covering right now.</p>}
          <Spend view={view} state={state} at={at} today={today} />
        </>
      )}
    </Sheet>
  )
}
