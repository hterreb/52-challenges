import { useState } from 'react'
import { engine, holidayCost } from '../../domain/engine'
import { addDays, isDate } from '../../domain/engine/dates'
import type { AppState, BoonsView, Command, LocalDate, Pause, Refusal } from '../../domain/types'
import { useNav } from '../../nav'
import { dispatch, useAppState, useNow } from '../../store'
import { BoonRow, Button, ChoiceGroup, ChoiceRow, Field, Sheet } from '../../ui'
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
  nothingMissed: 'Nothing is missed, so there is nothing to cover.',
  alreadyDone: 'That day is already done.',
  dayNotOpen: 'That day isn’t open any more.',
  paused: 'Those dates overlap a pause you already have.',
  notPaused: 'There is no pause to end.',
  pauseTooLong: 'A holiday pause can be 14 days at most.',
  invalidDates: 'Those dates don’t work. Start today or later, come back after that, and leave a day between two holidays.',
  reviewFirst: 'Close your week first, then pause.',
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

function CurrentPause({ pause, today, solid }: { pause: Pause; today: LocalDate; solid: boolean }) {
  const { toast } = useNav()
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
      {problem && <p role="alert">{problem}</p>}
      <Button
        variant={solid ? 'solid' : 'outline'}
        onClick={async () => {
          const failed = await send({ type: 'endPause' })
          setProblem(failed)
          if (!failed) toast(begun ? 'Pause ended. Good to have you back.' : 'Pause cancelled.')
        }}
      >
        {begun ? 'Come back early' : 'Cancel this pause'}
      </Button>
    </section>
  )
}

type Choice = { id: string; kind: 'cover'; runId: string; date: LocalDate } | { id: 'holiday' | 'health'; kind: 'holiday' | 'health' }

function Spend({ view, state, at, today }: { view: BoonsView; state: AppState; at: Date; today: LocalDate }) {
  const { close, toast } = useNav()
  const covers: Choice[] = view.coverable.map((c) => ({ id: `${c.runId}:${c.date}`, kind: 'cover', runId: c.runId, date: c.date }))
  // One pause at a time: end or cancel it to plan another.
  const pauses: Choice[] = view.pause ? [] : [{ id: 'holiday', kind: 'holiday' }, { id: 'health', kind: 'health' }]
  const choices = [...covers, ...pauses]

  const [picked, setPicked] = useState<string>()
  const [from, setFrom] = useState(today)
  const [holidayBack, setHolidayBack] = useState(addDays(today, 7))
  const [healthBack, setHealthBack] = useState('')
  const [problem, setProblem] = useState<string>()
  const [busy, setBusy] = useState(false)

  const choice = choices.find((c) => c.id === picked) ?? choices[0]
  if (!choice) return null

  const backOn = choice.kind === 'holiday' ? holidayBack : healthBack || undefined
  const command: Command =
    choice.kind === 'cover'
      ? { type: 'coverDay', runId: choice.runId, date: choice.date }
      : { type: 'startPause', kind: choice.kind, from, backOn }

  // The engine's own answer, before anything is saved.
  const preview = engine.reduce(state, command, at)
  const dated = isDate(from) && backOn !== undefined && isDate(backOn) && backOn > from
  const price = choice.kind === 'cover' ? 1 : choice.kind === 'holiday' && dated ? holidayCost(from, backOn) : 0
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
      : choice.kind === 'health'
        ? 'Pause for free'
        : paid > 0
          ? `Pause for ${boonWord(paid)}`
          : 'Pause'

  const confirm = async () => {
    setBusy(true)
    const failed = await send(command)
    setBusy(false)
    setProblem(failed)
    if (failed) return
    if (choice.kind === 'cover') return toast('Covered. That day counts.')
    toast(backOn ? `Paused until ${longDay(backOn)}. Nothing counts against you.` : 'Paused. Nothing counts against you.')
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
        {pauses.length > 0 && row(pauses[0]!, 'Holiday pause', 'Everything stops, up to 14 days', '1 a week')}
        {pauses.length > 0 && row(pauses[1]!, 'Health pause', 'For illness or a hard time', 'Free')}
      </ChoiceGroup>
      {choice.kind !== 'cover' && (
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
          <p className="ui-quiet">Your week picks up where it left off.</p>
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
          {view.pause && <CurrentPause pause={view.pause} today={today} solid={!view.coverable.length} />}
          {!view.coverable.length && <p className="ui-quiet">No missed day needs covering right now.</p>}
          <Spend view={view} state={state} at={at} today={today} />
        </>
      )}
    </Sheet>
  )
}
