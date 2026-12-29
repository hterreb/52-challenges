import { useState } from 'react'
import { engine, holidayCost } from '../../domain/engine'
import { addDays, isDate } from '../../domain/engine/dates'
import type { AppState, BadgeKind, BoonsView, Command, LocalDate, Pause, ReduceResult, Refusal, YearView } from '../../domain/types'
import { useNav } from '../../nav'
import { dispatch, useAppState, useNow } from '../../store'
import { BoonRow, Button, ChoiceGroup, ChoiceRow, Field, Sheet } from '../../ui'
import { COVERED } from '../today/OpenDays'
import { dateText, t, tn, tr, type Text } from '../../i18n'
import { BADGES } from './badges'
import './boons.css'

/** 'Saturday 9 January', from a local calendar day. */
const longDay = (date: LocalDate) => dateText(date, { weekday: 'long', day: 'numeric', month: 'long' })

const boonWord = (n: number) => tn(n, '1 boon', '{n} boons')

const REFUSALS: Partial<Record<Refusal, Text>> = {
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

const CANNOT_SAVE: Text = 'That didn’t save. Please try again.'

/** A refusal or storage error as a sentence, or undefined once it is saved. */
async function send(command: Command): Promise<string | undefined> {
  try {
    const result = await dispatch(command)
    return result.ok ? undefined : t(REFUSALS[result.reason] ?? CANNOT_SAVE)
  } catch {
    return t(CANNOT_SAVE)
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
  const returned = back > 0 ? ` ${tn(back, '1 boon comes back.', '{n} boons come back.')}` : ''
  const [problem, setProblem] = useState<string>()
  const begun = pause.from <= today
  const kind = pause.kind === 'holiday' ? t('Holiday pause') : t('Health pause')
  const until = pause.backOn ? ' ' + t('until {backOn}', { backOn: longDay(pause.backOn) }) : ''
  return (
    <section className="bn-pause" aria-label={kind}>
      <p>
        <b>{kind}</b>
      </p>
      <p>
        {begun
          ? t('Paused{until}. Nothing counts against you.', { until })
          : t('Planned from {from}{until}.', { from: longDay(pause.from), until })}
      </p>
      {back > 0 && <p>{begun
        ? tn(back, 'Come back now and 1 boon comes back.', 'Come back now and {n} boons come back.')
        : tn(back, 'Cancel it and 1 boon comes back.', 'Cancel it and {n} boons come back.')}</p>}
      {problem && <p role="alert">{problem}</p>}
      <Button
        variant={solid ? 'solid' : 'outline'}
        onClick={async () => {
          const failed = await send({ type: 'endPause' })
          setProblem(failed)
          if (!failed) toast(`${begun ? t('Pause ended. Good to have you back.') : t('Pause cancelled.')}${returned}`)
        }}
      >
        {begun ? t('Come back early') : t('Cancel this pause')}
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
      ? t('That needs {boons} and you hold {held}. You earn one for every full week.', { boons: boonWord(price), held: view.balance || t('none') })
      : t(REFUSALS[preview.reason] ?? CANNOT_SAVE)

  const label =
    choice.kind === 'cover'
      ? t('Cover for 1 boon')
      : choice.kind === 'restart'
        ? t('Restart for 1 boon')
        : choice.kind === 'swap'
        ? t('Choose the new card')
        : choice.kind === 'health'
        ? t('Pause for free')
        : paid > 0
          ? t('Pause for {paid}', { paid: boonWord(paid) })
          : t('Pause')

  const confirm = async () => {
    if (choice.kind === 'swap') return replace('swap', choice.runId)
    setBusy(true)
    const failed = await send(command!)
    setBusy(false)
    setProblem(failed)
    if (failed) return
    if (choice.kind === 'cover') return toast(t(COVERED))
    toast(choice.kind === 'restart' ? t('Your week starts again today.') : backOn ? t('Paused until {backOn}. Nothing counts against you.', { backOn: longDay(backOn) }) : t('Paused. Nothing counts against you.'))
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
      <ChoiceGroup legend={t('What would you like to do?')} hideLegend>
        {view.coverable.map((c, i) =>
          row(covers[i]!, c.date === addDays(today, -1) ? t('Cover yesterday') : t('Cover {date}', { date: longDay(c.date) }), tr(c.title), t('1 boon')),
        )}
        {view.restartable.map((c, i) => row(restarts[i]!, t('Restart this week'), tr(c.title), t('1 boon')))}
        {pauses.length > 0 && row(pauses[0]!, t('Holiday pause'), t('Up to 14 days, from any day'), t('1 per 7 days'))}
        {pauses.length > 0 && row(pauses[1]!, t('Health pause'), t('For illness or a hard time'), t('Free'))}
        {view.swappable.map((c, i) => row(swaps[i]!, t('Swap “{title}”', { title: tr(c.title) }), t('Another card takes the rest of this week'), t('1 boon')))}
      </ChoiceGroup>
      {choice.kind === 'restart' && (
        <p className="ui-quiet">
          {t('The missed days stop counting. They use up your days off first, and the boon covers the others. From today on, every day counts. It can still be a good week, but it earns no boon.')}
        </p>
      )}
      {isPause && (
        <>
          <div className="bn-dates">
            <Field label={t('From')} type="date" min={today} value={from} onChange={(e) => setFrom(e.target.value)} />
            <Field
              label={t('Back on')}
              type="date"
              min={from && addDays(from, 1)}
              value={choice.kind === 'holiday' ? holidayBack : healthBack}
              onChange={(e) => (choice.kind === 'holiday' ? setHolidayBack : setHealthBack)(e.target.value)}
              hint={choice.kind === 'health' ? t('Leave empty if you don’t know yet.') : undefined}
            />
          </div>
          {planned && planned.from !== from && <p>{t('Today is already done, so the pause starts tomorrow.')}</p>}
          <p className="ui-quiet">
            {t('Shows as paused. Paused days count as days off.')}
            {choice.kind === 'holiday' && ' ' + t('With two boons, one comes back if you’re back in 7 days.')}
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

/** The badges earned, and how to earn the others. They live here since D91. */
function Badges({ earned }: { earned: YearView['badges'] }) {
  const toCome = (Object.keys(BADGES) as BadgeKind[]).filter((kind) => !earned.some((b) => b.id === kind))
  return (
    <section className="ui-stackv" aria-labelledby="bn-badges">
      <h3 id="bn-badges">{tn(earned.length, '{n} badge', '{n} badges')}</h3>
      <ul className="bn-badges">
        {earned.map((b) => (
          <li key={b.id}>
            <b>{t(BADGES[b.id].name)}</b>
            <span>{t(BADGES[b.id].how)}</span>
            <small className="ui-quiet">{dateText(b.earnedOn, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</small>
          </li>
        ))}
      </ul>
      {toCome.length > 0 && (
        <>
          <h4>{t('Still to come')}</h4>
          <ul className="bn-badges bn-badges--open">
            {toCome.map((kind) => (
              <li key={kind}>
                <b>{t(BADGES[kind].name)}</b>
                <span>{t(BADGES[kind].how)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

export function BoonsSheet() {
  const { close } = useNav()
  const state = useAppState()
  const at = useNow()
  const view = state && engine.boonsView(state, at)
  const today = state && engine.todayView(state, at).date
  return (
    <Sheet title={t('Boons and badges')} onClose={close}>
      {state && view && today && (
        <>
          <BoonRow balance={view.balance} max={view.max} />
          <p>{t('You earn one for every full week, and can hold four.')}</p>
          {view.balance >= view.max && <p>{t('You’re holding four, the most you can. Use one whenever you like.')}</p>}
          {view.pause && <CurrentPause pause={view.pause} today={today} solid={!view.coverable.length} back={comesBack(state, at)} />}
          {!view.coverable.length && !view.restartable.length && <p className="ui-quiet">{t('No missed day needs covering right now.')}</p>}
          <Spend view={view} state={state} at={at} today={today} />
          <Badges earned={engine.yearView(state, at).badges} />
        </>
      )}
    </Sheet>
  )
}
