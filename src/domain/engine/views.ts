/** View models: everything a screen needs to know, worked out from the model. */
import type {
  BoonsView, CardView, Challenge, LocalDate, Pip, ReviewItem, ReviewView, Run, RunWeek, TodayView, YearCell, YearDetail, YearView,
} from '../types'
import { addDays, daysBetween, localDate } from './dates'
import {
  MAX_ACTIVE, MAX_BOONS, STEADY_WEEKS, WEEK_DAYS,
  amountFor, corner, coverLimit, live, missedCount, stage, type Model,
} from './model'

/** The week's days, what happened on them and what can still be done. */
export function dayFacts(m: Model, runWeek: RunWeek, challenge: Challenge) {
  const week = m.open!
  const days = m.weekDays(week)
  const p = m.progress(runWeek)
  const filled = new Set([...p.done, ...p.covered])
  const past = days.filter((d) => d < m.today)
  const todayIndex = days.indexOf(m.today)
  const todayOpen = todayIndex >= 0 && !filled.has(m.today) && p.count < p.needed

  /** Days missed once day number `n` (from 0) is over (D2). */
  const missedAfter = (n: number, covered = p.covered) => {
    const have = days.slice(0, n + 1).filter((d) => p.done.includes(d)).length + covered.length
    return missedCount(p.needed, have, WEEK_DAYS - 1 - n)
  }
  const daysLeft = WEEK_DAYS - past.length - (todayIndex >= 0 && filled.has(m.today) ? 1 : 0)
  const missed = missedCount(p.needed, p.done.length + p.covered.length, daysLeft)

  const canCover =
    challenge.boonCover && missed > 0 && m.balance > 0 && p.covered.length < coverLimit(p.needed)
  const coverable = canCover ? past.filter((d) => !filled.has(d)) : []

  return { days, p, filled, past, todayIndex, todayOpen, missed, missedAfter, coverable }
}

function pipsFor(f: ReturnType<typeof dayFacts>, today: LocalDate): Pip[] {
  const { p, days } = f
  const kind = (d: LocalDate): Pip | undefined =>
    p.done.includes(d) ? 'done' : p.covered.includes(d) ? 'covered' : undefined
  // Seven days needed: one pip for each day of the week, in date order.
  if (p.needed === WEEK_DAYS) {
    return Array.from({ length: WEEK_DAYS }, (_, i): Pip => {
      const d = days[i]
      if (!d) return 'open'
      return kind(d) ?? (d < today ? 'missed' : d === today ? 'today' : 'open')
    })
  }
  const pips: Pip[] = days.map(kind).filter((k) => k !== undefined).slice(0, p.needed)
  for (let i = 0; i < f.missed && pips.length < p.needed; i++) pips.push('missed')
  if (f.todayOpen && pips.length < p.needed) pips.push('today')
  while (pips.length < p.needed) pips.push('open')
  return pips
}

export function cardView(m: Model, run: Run, challenge: Challenge): CardView {
  const runWeek = m.open && m.runWeeks.find((rw) => rw.weekId === m.open!.id && rw.runId === run.id)
  const good = m.goodWeeks(run.id)
  const amount = runWeek?.amount ?? amountFor(challenge, run)
  const paused = m.pauseOn(m.today) !== undefined
  const todayCheckIn = m.checkIns.find((c) => c.runId === run.id && c.date === m.today)

  let pips: Pip[] = Array<Pip>(amount.days).fill('open')
  let count = 0
  let canCheckIn = false
  let opensAt: string | undefined
  let yesterday: CardView['yesterday']
  let coverable: LocalDate[] = []
  let firstDays = false

  if (runWeek) {
    const f = dayFacts(m, runWeek, challenge)
    pips = pipsFor(f, m.today)
    count = f.p.count
    coverable = f.coverable
    const early = challenge.evening && m.time < m.settings.eveningTime
    canCheckIn = f.todayOpen && !early
    if (f.todayOpen && early) opensAt = m.settings.eveningTime

    const before = addDays(m.today, -1)
    const y = f.days.indexOf(before)
    if (y >= 0 && !f.filled.has(before) && f.missed > 0 && f.missedAfter(y) > f.missedAfter(y - 1)) {
      const late = m.now.getHours() < 12 && f.p.count < f.p.needed
      const cover = coverable.includes(before)
      if (late || cover) yesterday = { date: before, canCheckIn: late, canCover: cover }
    }

    firstDays = f.todayIndex >= 0 && f.todayIndex < 3 // D19
  }

  const mark = corner(run, good)
  const name =
    challenge.title.toLowerCase().includes(amount.text.toLowerCase()) || amount.text === 'None'
      ? challenge.title
      : `${challenge.title}${/^\d/.test(amount.text) ? ' ' : ', '}${amount.text}`
  const todayText = !runWeek
    ? ' Starts next week.'
    : paused
      ? ' Paused.'
      : todayCheckIn
        ? ' Today is done.'
        : canCheckIn
          ? ' Today is open.'
          : opensAt
            ? ` Today opens at ${opensAt}.`
            : ''

  return {
    runId: run.id,
    challenge,
    level: runWeek?.level ?? run.level,
    amount,
    cue: run.cue,
    corner: mark,
    goodWeeks: good,
    stage: stage(run, good),
    pips,
    count,
    needed: amount.days,
    doneToday: todayCheckIn !== undefined,
    todayCheckIn,
    canCheckIn,
    joined: runWeek !== undefined,
    nextLevel: run.level,
    nextAmount: amountFor(challenge, run),
    lightNow: runWeek !== undefined && runWeek.level !== 'light' && m.open!.startedOn <= m.today && !m.reviewDue(),
    journal: m.checkIns
      .filter((c) => c.runId === run.id && (c.text || c.person))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map(({ date, text, person }) => ({ date, text, person })),
    opensAt,
    yesterday,
    coverable,
    showSafetyReminder: challenge.safety === 'alcohol' && firstDays,
    label: `${mark === 'K' ? 'Kept' : `Week ${mark}`}. ${name}. ${count} of ${amount.days} ${amount.days === 1 ? 'day' : 'days'} done.${todayText}`,
  }
}

/** Cards of the running challenges, newest first. */
export function cards(m: Model): CardView[] {
  return m.activeRuns().flatMap((run) => {
    const challenge = m.challengeOf(run.challengeId)
    return challenge ? [cardView(m, run, challenge)] : []
  })
}

/** What the review shows. The reducer uses the same numbers when the week is closed. */
export function reviewItems(m: Model): { runWeek: RunWeek; run: Run; item: ReviewItem }[] {
  let balance = m.balance
  return m.activeRuns().flatMap((run) => {
    const runWeek = m.runWeeks.find((rw) => rw.weekId === m.open?.id && rw.runId === run.id)
    const challenge = m.challengeOf(run.challengeId)
    if (!runWeek || !challenge) return []
    const result = m.resultOf(m.progress(runWeek))
    const fullBoon = result === 'full' && !runWeek.switchedToLight
    const boonsFull = fullBoon && balance >= MAX_BOONS
    const earnsBoon = fullBoon && !boonsFull
    if (earnsBoon) balance++
    const before = m.goodWeeks(run.id)
    const after = before + (result === 'short' ? 0 : 1)
    const item: ReviewItem = {
      card: cardView(m, run, challenge),
      result,
      earnsBoon,
      boonsFull,
      goodWeeksAfter: after,
      becomesSteady: before < STEADY_WEEKS && after >= STEADY_WEEKS,
      askHabit: after >= run.askHabitAt,
      suggestLight: result === 'short',
      // Notes come from the library (Part 2 of the spec).
      weeklyOption:
        challenge.note === 'One active day a week after week 1' && after >= 1 && runWeek.amount.days > 1
          ? { ...runWeek.amount, days: 1 }
          : undefined,
      suggestEightWeeks: challenge.note === 'Suggest eight weeks' && result !== 'short' && after === 2,
    }
    return [{ runWeek, run, item }]
  })
}

function reviewView(m: Model, after: (results: RunWeek[]) => Model): ReviewView {
  const items = reviewItems(m)
  const closed = after(items.map(({ runWeek, item }) => ({ ...runWeek, result: item.result })))
  const newBadges = closed.newBadges()
  // Given at check-in, so it is already held. The review still tells of it.
  if (live(m.state.badges).some((b) => b.id === 'comeback' && b.earnedOn >= m.open!.startedOn)) newBadges.push('comeback')
  return { weekIndex: m.open!.index, items: items.map((i) => i.item), newBadges }
}

/** The first week back: the week a pause ended in, or the one that starts right after it. */
function backFromPause(m: Model) {
  if (!m.open || m.pauseOn(m.today)) return false
  const previous = m.weeks.filter((w) => w.reviewedOn).at(-1)
  const since = previous ? addDays(m.dayAfter(previous), -1) : addDays(m.open.startedOn, -8)
  return m.pauses.some((p) => p.backOn !== undefined && p.backOn > p.from && p.backOn <= m.today && p.backOn > since)
}

export function todayView(m: Model, after: (results: RunWeek[]) => Model): TodayView {
  const { open, today, settings } = m
  const pause = m.pauseOn(today)
  const mode: TodayView['mode'] =
    !settings.adult || !settings.startOn
      ? 'setup'
      : pause
        ? 'paused'
        : m.reviewDue()
          ? 'review'
          : !open
            ? 'choose'
            : open.startedOn > today
              ? 'waiting'
              : 'running'

  const days = open ? m.weekDays(open) : []
  const dayOfWeek = mode === 'review' ? WEEK_DAYS : days.filter((d) => d <= today).length
  const startsOn = open ? open.startedOn : settings.startOn
  const active = m.activeRuns()
  const toAdd = m.goodWeeksToAdd()

  return {
    mode,
    date: today,
    weekIndex: open?.index ?? m.nextIndex,
    dayOfWeek: open && mode !== 'setup' && mode !== 'waiting' && dayOfWeek > 0 ? dayOfWeek : undefined,
    startsOn: startsOn && startsOn > today ? startsOn : undefined,
    cards: cards(m),
    boons: m.balance,
    pause: pause && { pause, day: daysBetween(pause.from, today) + 1 },
    review: mode === 'review' ? reviewView(m, after) : undefined,
    newCardStartsOn: m.newCardStart(),
    canAddCard: mode !== 'setup' && active.length < MAX_ACTIVE && toAdd === 0,
    goodWeeksToAdd: active.length < MAX_ACTIVE && toAdd > 0 ? toAdd : undefined,
    keptDue:
      mode === 'running' || mode === 'choose' || mode === 'waiting'
        ? m.runs
            .filter(m.keptDue)
            .sort(m.byNewest)
            .map((run) => ({ runId: run.id, title: m.challengeOf(run.challengeId)!.title }))
        : [],
    suggestLightAfterPause: backFromPause(m),
  }
}

export function yearView(m: Model, year?: number): YearView {
  // One cell for each week and for each full seven days of a pause (D1), in date order.
  const filled: { at: LocalDate; cell: YearCell; detail: YearDetail }[] = []
  for (const week of m.weeks) {
    const rows = m
      .runWeeksOf(week)
      .flatMap((rw) => {
        const run = m.runs.find((r) => r.id === rw.runId)
        return run ? [{ rw, run }] : []
      })
      .sort((a, b) => m.byNewest(a.run, b.run))
    const newest = rows[0]
    const suit = newest && m.challengeOf(newest.run.challengeId)?.suit
    const state = week.id === m.open?.id ? 'now' : (newest?.rw.result ?? 'short')
    const at = m.weekDays(week)[0] ?? week.startedOn
    const cards = rows.flatMap(({ rw, run }) => {
      const challenge = m.challengeOf(run.challengeId)
      if (!challenge) return []
      const { count, needed } = m.progress(rw)
      const { title, suit } = challenge
      const result = state === 'now' ? undefined : rw.result
      return [{ runId: run.id, title, suit, amount: rw.amount.text, count, needed, result }]
    })
    filled.push({ at, cell: { state, suit }, detail: { from: at, cards } })
  }
  for (const pause of m.pauses) {
    const end = pause.backOn && pause.backOn < m.today ? pause.backOn : m.today
    for (let d = 7; d <= daysBetween(pause.from, end); d += 7) {
      const at = addDays(pause.from, d - 7)
      filled.push({ at, cell: { state: 'paused' }, detail: { from: at, pause: pause.kind, cards: [] } })
    }
  }
  filled.sort((a, b) => a.at.localeCompare(b.at))

  const now = filled.findIndex((f) => f.cell.state === 'now')
  const current = now >= 0 ? now : filled.length
  const shown = year !== undefined && Number.isInteger(year) && year >= 1 ? year : Math.floor(current / 52) + 1

  return {
    cells: Array.from({ length: 52 }, (_, i): YearCell => filled[(shown - 1) * 52 + i]?.cell ?? { state: 'open' }),
    details: filled.slice((shown - 1) * 52, shown * 52).map((f) => f.detail),
    position: (current % 52) + 1,
    year: shown,
    challenges: [...m.runs].sort(m.byNewest).flatMap((run) => {
      const challenge = m.challengeOf(run.challengeId)
      if (!challenge) return []
      const good = m.goodWeeks(run.id)
      return [{ runId: run.id, challenge, corner: corner(run, good), stage: stage(run, good), goodWeeks: good, state: run.state }]
    }),
    badges: live(m.state.badges).sort((a, b) => a.earnedOn.localeCompare(b.earnedOn) || a.id.localeCompare(b.id)),
  }
}

export function boonsView(m: Model): BoonsView {
  return {
    pause: m.pauseOn(m.today) ?? m.pauses.find((p) => p.from > m.today),
    balance: m.balance,
    max: MAX_BOONS,
    coverable: cards(m).flatMap((c) => c.coverable.map((date) => ({ runId: c.runId, title: c.challenge.title, date }))),
    longestHoliday: m.balance >= 2 ? 14 : m.balance === 1 ? 7 : 0,
  }
}

/** FNV-1a: a fixed shuffle without Math.random. */
function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}

export function suggest(m: Model, skip: string[] = []): Challenge | undefined {
  const since = addDays(localDate(m.now), -12 * 7)
  const first = m.runs.length === 0
  const inUse = new Set(
    m.runs.filter((r) => r.state !== 'finished' || (r.endedOn ?? m.today) > since).map((r) => r.challengeId),
  )
  const used = (c: Challenge) => m.runs.filter((r) => m.challengeOf(r.challengeId)!.suit === c.suit).length
  const skipped = (c: Challenge) => skip.filter((id) => id === c.id).length
  const order = (c: Challenge) => hash(`${m.weeks.length}:${c.id}`)

  return m.all
    .filter(
      (c) =>
        !inUse.has(c.id) &&
        !(first && c.safety) &&
        !c.topics.some((t) => m.settings.hiddenTopics.includes(t)) &&
        m.blocked(c.id) === undefined,
    )
    .sort((a, b) => skipped(a) - skipped(b) || used(a) - used(b) || order(a) - order(b))[0]
}
