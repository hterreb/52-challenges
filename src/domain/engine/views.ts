/** View models: everything a screen needs to know, worked out from the model. */
import type {
  Amount, AppState, BoonsView, CardView, Challenge, DayAction, LocalDate, LocalTime, Pip, PlannedCard, ReviewItem, ReviewView, ReviewWeek, Run,
  RunWeek, TodayView, YearCell, YearDetail, YearView,
} from '../types'
import { addDays, daysBetween, firstMonday, weekDays, weekNo, yearOf } from './dates'
import {
  MAX_ACTIVE, MAX_BOONS, STEADY_WEEKS, WEEK_DAYS,
  corner, coverLimit, inStack, isGood, live, stage, type Model, type Progress,
} from './model'
import { OUTING, outingPlan } from './outing'
import { openPlan, runIdOf } from './plan'
import { t, tn, tr, type Text } from '../../i18n'

/**
 * A boon covers an active day only (D3, D50). While a day off is left, that can fill the day instead. A boon is never
 * spent on a week that cannot reach its goal any more.
 */
export function canCover(m: Model, row: RunWeek, p: Progress) {
  const run = m.runOf(row)
  return (
    m.challengeOf(run.challengeId)!.boonCover && p.spare === 0 && p.covered < coverLimit(row.amount.activeDays) && m.balance > 0 &&
    (run.endedOn === undefined || run.endedOn >= addDays(row.weekId, WEEK_DAYS - 1))
  )
}

/**
 * What fills the missed days if this week starts again today (D67): the days off that are left, then the boon. Only until
 * Thursday, so that four days are still to do, and only if the days off are not enough. A single missed day is covered instead.
 */
export function restart(m: Model, row: RunWeek): { rest: LocalDate[]; cover: LocalDate[] } | undefined {
  const run = m.runOf(row)
  const { days, spare } = m.progress(row)
  const missed = weekDays(row.weekId).filter((date, i) => date < m.today && !days[i])
  const possible =
    m.challengeOf(run.challengeId)!.boonCover && m.today <= addDays(row.weekId, 3) && !m.pauseOn(m.today) &&
    spare >= 0 && missed.length > Math.max(1, spare) && missed.every((date) => m.isOpen(row, date)) &&
    (run.endedOn === undefined || run.endedOn >= addDays(row.weekId, WEEK_DAYS - 1))
  return possible ? { rest: missed.slice(0, spare), cover: missed.slice(spare) } : undefined
}

/**
 * A switch to light during a week costs its boon (D4, D33). Not after a pause that was over by Monday while the card has
 * nothing checked in yet: then it counts from this Monday (D52).
 */
export function lightCostsBoon(m: Model, row: RunWeek) {
  const { done, rest, covered } = m.progress(row)
  return done + rest + covered > 0 || !m.afterPause(WEEK_DAYS).some((p) => p.backOn! <= row.weekId)
}

/** The past days of these weeks that something can still be done about (D47). */
function pastDays(m: Model, rows: RunWeek[]): CardView['pastDays'] {
  return rows.flatMap((row) => {
    const p = m.progress(row)
    const open: DayAction[] = ['checkIn', ...(p.spare > 0 ? ['rest' as const] : []), ...(canCover(m, row, p) ? ['cover' as const] : [])]
    return weekDays(row.weekId).flatMap((date, i) => {
      if (date >= m.today || !m.isOpen(row, date) || p.days[i] === 'covered') return []
      // A day of the card before it stays as it is (D62).
      if (p.days[i] && !m.checkInOn.has(`${row.runId}:${date}`)) return []
      return [{ date, can: p.days[i] ? ['undo' as const] : open }]
    })
  })
}

/** The goal under a card’s title (D50). */
export function goalLine(needed: number, workout: boolean) {
  const free = WEEK_DAYS - needed
  if (!free) return t('Every day')
  if (workout) return `${tn(needed, '1 workout', '{n} workouts')}, ${tn(free, '1 rest day', '{n} rest days')}`
  return `${tn(needed, '1 active day', '{n} active days')}, ${tn(free, '1 day off', '{n} days off')}`
}

const COUNT_WORDS = ['', 'one', 'two', 'three', 'four', 'five', 'six']

/**
 * An amount and its days: '20 minutes, every day'. A card passes its goal line, a list says '4 days a week'.
 * 'Once a day', 'Two this week' and 'Four evenings' say the days themselves, and the title says 'None'.
 */
export function amountText({ text, activeDays }: Amount, goal?: string) {
  const daily = activeDays === WEEK_DAYS
  const days = goal ?? (daily ? t('Every day') : tn(activeDays, '{n} day a week', '{n} days a week'))
  if (text === 'None') return days
  const saysDays = daily
    ? /^(every|jede[nrs]?) |\b(a|all|each) day\b|\btäglich\b|\b(am|pro|den ganzen) tag\b/i.test(text)
    : text.includes('this week') || text.toLowerCase().startsWith(`${COUNT_WORDS[activeDays]} `)
  const words = tr(text)
  if (!saysDays) return `${words}, ${days[0]!.toLowerCase()}${days.slice(1)}`
  const off = goal?.split(', ')[1]
  return off ? `${words}, ${off}` : words
}

const DAY_NAMES: Text[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday']

/** Each day by name, as the screen reader hears it. */
const dayWords = (pips: Pip[], workout: boolean, opensAt?: LocalTime) => {
  const words: Record<Pip, string> = {
    done: t('done'), rest: workout ? t('rest day') : t('day off'), covered: t('covered by a boon'), paused: t('paused'),
    missed: t('not checked in'), today: opensAt ? t('today, opens at {opensAt}', { opensAt }) : t('today, open'), open: t('to come'),
  }
  return pips.map((pip, i) => `${t(DAY_NAMES[i]!)} ${words[pip]}`).join(', ')
}

/** When the app proposes a rest, 0 for Monday: every other day between workouts, or the weekend (D60). Any other day is fine too. */
const restDays = (workout: boolean, needed: number) => (workout ? (needed === 4 ? [1, 3, 5] : []) : needed === 5 ? [5, 6] : [])

/** A card in one week, the current one unless told otherwise. */
export function cardView(m: Model, run: Run, challenge: Challenge, weekId = m.thisWeek): CardView {
  const row = m.rowOn(run.id, weekId)
  const good = m.goodWeeks(run)
  const amount = row?.amount ?? m.amountOf(challenge, run)
  const needed = amount.activeDays
  const days = weekDays(weekId)
  const p = row && m.progress(row)
  const todayIndex = days.indexOf(m.today)
  const todayCheckIn = todayIndex < 0 ? undefined : m.checkIns.find((c) => c.runId === run.id && c.date === m.today)

  const todayOpen = row !== undefined && todayIndex >= 0 && m.isOpen(row, m.today)
  const toFill = todayOpen && !p!.days[todayIndex]
  const early = challenge.evening && !challenge.morning && m.time < m.settings.eveningTime
  const canCheckIn = toFill && !early
  const opensAt = toFill && early ? m.settings.eveningTime : undefined
  const restLeft = p ? Math.max(0, p.spare) : WEEK_DAYS - needed
  const count = p ? Math.min(needed, p.done + p.covered) : 0

  const pips = days.map((date, i): Pip => {
    const filled = p?.days[i]
    if (filled) return filled
    if (!row || date > (run.endedOn ?? date)) return 'open'
    return date < m.today ? 'missed' : toFill && i === todayIndex ? 'today' : 'open'
  })

  const waitsForSafety = m.awaitsSafety(run, m.today)
  const lightNow = todayIndex >= 0 && row !== undefined && row.level !== 'light' && !m.closed.has(weekId)
  const mark = corner(m.stateOf(run), good)
  const name =
    challenge.title.toLowerCase().includes(amount.text.toLowerCase()) || amount.text === 'None'
      ? tr(challenge.title)
      : `${tr(challenge.title)}${/^\d/.test(amount.text) ? ' ' : ', '}${tr(amount.text)}`
  return {
    runId: run.id,
    challenge,
    level: row?.level ?? run.level,
    amount,
    cue: run.cue,
    detail: run.detail,
    corner: mark,
    goodWeeks: good,
    stage: stage(m.stateOf(run), good),
    pips,
    count,
    needed,
    restLeft,
    // Also done with the card that this one took over from today (D62).
    doneToday: todayCheckIn !== undefined || (todayIndex >= 0 && m.checkInOn.has(`${run.takesOver}:${m.today}`)),
    todayCheckIn,
    canCheckIn,
    canRest: toFill && restLeft > 0,
    restProposed: toFill && restLeft > 0 && restDays(challenge.workout, needed).includes(todayIndex),
    canUndo: todayOpen && todayCheckIn !== undefined,
    canSwap: m.canSwap(run),
    canSwapForBoon: m.balance > 0 && m.canSwapForBoon(run),
    joined: row !== undefined,
    leaving: run.state !== 'active' && m.stateOf(run) === 'active' ? run.state : undefined,
    nextLevel: run.level,
    nextAmount: m.amountOf(challenge, run),
    lightNow,
    lightCostsBoon: lightNow && lightCostsBoon(m, row!),
    waitsForSafety,
    journal: m.checkIns
      .filter((c) => c.runId === run.id && (c.text || c.person))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(({ date, text, person }) => ({ date, text, person })),
    outing: challenge.id === OUTING ? outingPlan(m.checkIns.filter((c) => c.runId === run.id), needed, m.today) : undefined,
    opensAt,
    pastDays: pastDays(m, m.openRows(run.id)),
    // D19: the first three days of the week that are not paused, and the first three after a pause.
    showSafetyReminder:
      row !== undefined && m.safetyKinds(run).includes('alcohol') &&
      (days.filter((d) => !m.pauseOn(d)).slice(0, 3).includes(m.today) || (!m.pauseOn(m.today) && m.afterPause(3).length > 0)),
    label:
      `${mark === 'K' ? t('Kept') : t('Week {n}', { n: mark })}. ${name}. ${goalLine(needed, challenge.workout)}. ${dayWords(pips, challenge.workout, opensAt)}.` +
      `${waitsForSafety ? ` ${t('Waits for the safety question.')}` : ''}${row ? '' : ` ${t('Starts next week.')}`}`,
  }
}

/** The planned card, drawn as it will start. */
const waitingCard = (m: Model, { week, challenge, level, cue, detail, amount }: PlannedCard): CardView => ({
  ...cardView(m, {
    id: runIdOf(week, challenge.id), challengeId: challenge.id, level, cue, detail, startedOn: week, state: 'active', askHabitAt: 0, updatedAt: 0,
    ...(level === 'own' && { ownAmount: amount }),
  }, challenge),
  amount,
})

/** Cards of the stack, newest first. */
export function cards(m: Model): CardView[] {
  return m.stackOn(m.today).map((run) => cardView(m, run, m.challengeOf(run.challengeId)!))
}

export interface ReviewEntry {
  run: Run
  /** The rows the review closes, oldest first, each with its result. */
  rows: RunWeek[]
  item: ReviewItem
}

/** What the review shows. The reducer uses the same numbers when the weeks are closed. */
export function reviewEntries(m: Model, weeks = m.weeksToReview()): ReviewEntry[] {
  let balance = m.balance
  const closing = m.rows
    .filter((row) => weeks.includes(row.weekId))
    .map((row) => {
      const result = m.resultOf(row)
      const { done, covered } = m.progress(row)
      const needed = row.amount.activeDays
      const fullBoon = result === 'full' && !row.switchedToLight
      const boonsFull = fullBoon && balance >= MAX_BOONS
      const earnsBoon = fullBoon && !boonsFull
      if (earnsBoon) balance++
      const week = { weekId: row.weekId, result, count: Math.min(needed, done + covered), needed, earnsBoon, boonsFull }
      return { row: { ...row, result }, week }
    })

  const closingRows = closing.map((c) => c.row)
  const runs = [...new Set(closingRows.map(m.runOf))].sort(m.byNewest)
  return runs.map((run) => {
    const challenge = m.challengeOf(run.challengeId)!
    const mine = closing.filter((c) => c.row.runId === run.id)
    const rows = mine.map((c) => c.row)
    const weeksShown: ReviewWeek[] = mine.map((c) => ({ ...c.week, pips: cardView(m, run, challenge, c.week.weekId).pips }))
    const latest = rows.at(-1)!
    const before = m.goodWeeks(run)
    const after = m.goodWeeks(run, [...m.closedRows, ...closingRows])
    // Two runs of one challenge can wait in the same review. Only the newest one says what is new.
    const newest = runs.find((r) => r.challengeId === run.challengeId) === run
    const smokeFreeWeek =
      challenge.safety === 'smoking' && challenge.source === 'library' ? m.fourInARow(challenge.id, closingRows) : undefined
    const decide = run.state === 'active'
    return {
      run,
      rows,
      item: {
        card: { ...cardView(m, run, challenge, latest.weekId), pastDays: pastDays(m, rows) },
        weeks: weeksShown,
        decide,
        goodWeeksAfter: after,
        becomesSteady: newest && before < STEADY_WEEKS && after >= STEADY_WEEKS,
        askHabit: decide && after >= run.askHabitAt,
        suggestLight: decide && latest.result === 'short',
        suggestEightWeeks: newest && challenge.eightWeeks === true && before < 2 && after >= 2,
        smokeFree: rows.some((row) => row.weekId === smokeFreeWeek),
      },
    }
  })
}

function reviewView(m: Model): ReviewView | undefined {
  const weeks = m.weeksToReview()
  if (!weeks.length) return undefined
  const entries = reviewEntries(m, weeks)
  return { weeks, items: entries.map((e) => e.item), newBadges: m.newBadges(entries.flatMap((e) => e.rows)) }
}

/** Weeks since the first one, from 0. Negative before it. */
const weekNumber = (m: Model) => daysBetween(m.firstWeek, m.thisWeek) / WEEK_DAYS

export function todayView(m: Model): TodayView {
  const { today, thisWeek, settings } = m
  const pause = m.pauseOn(today)
  const stack = m.stackOn(today)
  const set = settings.adult && settings.startOn !== undefined
  const plan = openPlan(m)
  const next = set ? plan.next(!m.closed.has(addDays(plan.openMonday(), -WEEK_DAYS))) : undefined
  // With no card in the stack, the planned one waits for its Monday.
  const waiting = !stack.length && next?.what === 'starts' ? next : undefined
  const mode: TodayView['mode'] = !set
    ? 'setup'
    : pause
      ? 'paused'
      : stack.length
        ? 'running'
        : next!.what !== 'nothing'
          ? 'waiting'
          : 'choose'
  const room = m.stackOn(m.nextMonday).length < MAX_ACTIVE
  const toAdd = m.goodWeeksToAdd()

  return {
    mode,
    date: today,
    weekIndex: set ? Math.max(0, weekNumber(m) + 1) : 0,
    dayOfWeek: daysBetween(thisWeek, today) + 1,
    startsOn: mode === 'waiting' ? waiting?.week : undefined,
    cards: waiting && !pause ? [waitingCard(m, waiting.card!)] : cards(m),
    boons: m.balance,
    pause: pause && { pause, day: daysBetween(pause.from, today) + 1 },
    review: reviewView(m),
    newCardStartsOn: m.nextMonday,
    next,
    madeRoom: plan.madeRoom(),
    goodWeeksToAdd: room && toAdd > 0 ? toAdd : undefined,
    keptDue: pause
      ? []
      : m.runs
          .filter(m.keptDue)
          .sort(m.byNewest)
          .map((run) => ({ runId: run.id, title: m.challengeOf(run.challengeId)!.title })),
    askSafety: [
      ...[...m.runs]
        .filter(m.asksSafety)
        .sort(m.byNewest)
        .map((run) => ({
          runId: run.id, challenge: m.challengeOf(run.challengeId)!, kinds: m.safetyKinds(run), waits: m.awaitsSafety(run, today), ...(run.asksFirst && { startsOn: run.startedOn }),
        })),
      ...(set ? plan.asking() : []).map((w) => ({
        runId: runIdOf(w.id, w.challengeId), challenge: m.challengeOf(w.challengeId)!, startsOn: w.id, kinds: m.safetyKinds(w), waits: plan.mustAnswer(w),
      })),
    ],
    bringBack: pause
      ? []
      : m.runs
          .filter(m.offeredBack)
          .sort(m.byNewest)
          .map(({ id, challengeId }) => ({ runId: id, challengeId, title: m.challengeOf(challengeId)!.title })),
    suggestLightAfterPause: !pause && m.afterPause(WEEK_DAYS).length > 0,
  }
}

/** All the year shows of a card, also after an own one was deleted. */
const face = ({ id, suit, title }: Challenge) => ({ id, suit, title })

export function yearView(m: Model, year?: number): YearView {
  const plan = openPlan(m)
  const [first, thisYear, nextYear] = [Math.min(yearOf(m.firstWeek), yearOf(m.thisWeek)), yearOf(m.thisWeek), yearOf(plan.nextYear)]
  const years = Array.from({ length: nextYear + 1 - first }, (_, i) => first + i)
  // Once no week of this year is left to plan, next year comes first (D63).
  const shown = years.find((y) => y === year) ?? yearOf(m.nextMonday)
  // One cell for each calendar week, whatever happened in it (D22).
  const mondays: LocalDate[] = []
  for (let id = firstMonday(shown); yearOf(id) === shown; id = addDays(id, WEEK_DAYS)) mondays.push(id)

  // Oldest week first, so the last good one stays.
  const lastGood = new Map(m.rows.filter((rw) => isGood(rw.result)).map((rw) => [rw.runId, rw.weekId]))
  const filled = mondays
    .filter((weekId) => weekId <= m.thisWeek)
    .map((weekId): { cell: YearCell; detail: YearDetail } => {
      const rows = m.rows.filter((rw) => rw.weekId === weekId)
      const results = rows.map(m.resultOf)
      const pause = weekDays(weekId).map(m.pauseOn).find(Boolean)
      const answered = m.closed.has(weekId)
      const newest = rows[0] && (rows[0].result ?? results[0])
      const state = answered || weekId < m.thisWeek ? (newest ?? (pause ? 'paused' : 'empty')) : 'now'
      // A result with check-ins stands only once the review is answered (D48).
      const waits = !answered && state !== 'now' && results.some((r) => r !== 'empty' && r !== 'paused')
      return {
        cell: {
          week: weekId,
          state: weekId < m.firstWeek ? 'before' : waits ? 'review' : state,
          challenge: rows[0] && face(m.challengeOf(m.runOf(rows[0]).challengeId)!),
          light: rows[0]?.level === 'light' && (state === 'full' || state === 'covered'),
          others: rows.slice(1).map((rw) => m.challengeOf(m.runOf(rw).challengeId)!.suit),
          kept: rows.map(m.runOf).filter((run) => run.state === 'kept' && lastGood.get(run.id) === weekId).map((run) => face(m.challengeOf(run.challengeId)!)),
        },
        detail: {
          from: weekId,
          pause: pause?.kind,
          cards: rows.map((rw) => {
            const run = m.runOf(rw)
            const challenge = m.challengeOf(run.challengeId)!
            const { done, covered } = m.progress(rw)
            const needed = rw.amount.activeDays
            return {
              runId: rw.runId, challenge: face(challenge), amount: rw.amount.text, count: Math.min(needed, done + covered), needed, result: rw.result,
              pips: cardView(m, run, challenge, weekId).pips,
            }
          }),
        },
      }
    })

  const weeks = shown === nextYear && m.settings.startOn ? plan.withNextYear() : undefined
  const coming = plan.coming(weeks).filter((w) => mondays.includes(w.id)).map(plan.view)
  const planned = new Map(coming.map((w) => [w.week, w]))
  const ready = shown < nextYear || m.thisWeek >= plan.nextYearFrom
  return {
    // A week that no card ran in yet shows the planned one.
    cells: mondays.map((week, i): YearCell => {
      const cell = filled[i]?.cell ?? { week, state: 'open' }
      const card = planned.get(week)
      return cell.challenge || !card ? cell : { ...cell, challenge: face(card.challenge), chosen: card.chosen }
    }),
    details: filled.map((f) => f.detail),
    coming,
    emptyWeeks: ready ? mondays.filter((id) => id >= m.nextMonday && !planned.has(id)).length : 0,
    readyOn: ready ? undefined : plan.nextYearFrom,
    saved: plan.savedCards(),
    position: shown === thisYear ? weekNo(m.thisWeek) : undefined,
    weeksLeft: mondays.filter((id) => id > m.thisWeek).length,
    year: shown,
    years,
    // A card that was swapped away for free in its first week never ran.
    challenges: m.runs.filter((r) => !m.replaced(r) && (inStack(r, m.today) || m.hadWeek.has(r.id))).sort(m.byNewest).map((run) => {
      const good = m.goodWeeks(run)
      const state = m.stateOf(run)
      return {
        runId: run.id, challenge: m.challengeOf(run.challengeId)!, corner: corner(state, good), stage: stage(state, good), goodWeeks: good, state,
      }
    }),
    badges: live(m.state.badges).sort((a, b) => a.earnedOn.localeCompare(b.earnedOn) || a.id.localeCompare(b.id)),
  }
}

export function boonsView(m: Model): BoonsView {
  const named = (run: Run) => ({ runId: run.id, title: m.challengeOf(run.challengeId)!.title })
  return {
    pause: m.pauseOn(m.today) ?? m.pauses.find((p) => p.from > m.today),
    balance: m.balance,
    max: MAX_BOONS,
    // A stopped card too, while its week is open.
    coverable: [...m.runs].sort(m.byNewest).flatMap((run) =>
      pastDays(m, m.openRows(run.id))
        .filter((d) => d.can.includes('cover'))
        .map(({ date }) => ({ ...named(run), date })),
    ),
    swappable: m.stackOn(m.today).filter(m.canSwapForBoon).map(named),
    restartable: m.stackOn(m.today).filter((run) => {
      const row = m.rowOn(run.id, m.today)
      return row && restart(m, row)
    }).map(named),
    longestHoliday: m.balance >= 2 ? 14 : m.balance === 1 ? 7 : 0,
  }
}

/** The planned cards whose whole week lies in a pause like this one (D28). */
export function pausedCards(m: Model, from: LocalDate, backOn?: LocalDate): PlannedCard[] {
  const plan = openPlan(m)
  return plan.coming()
    .filter((w) => w.id >= from && (backOn === undefined || addDays(w.id, WEEK_DAYS) <= backOn))
    .map(plan.view)
}

/** The cards the person gave an amount of their own (D30), in the plan, on a card that ran, or saved for later. */
export const adaptedCards = ({ plan, saved, runs }: AppState) =>
  new Set([...plan, ...saved, ...runs].filter((c) => c.level === 'own').map((c) => c.challengeId))
