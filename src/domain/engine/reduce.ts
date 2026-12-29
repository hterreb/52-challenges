/** Every command, turned into the records it changes. Nothing here reads the clock or changes its input. */
import type {
  Amount, AppState, CardSetup, Challenge, Change, Command, Level, OwnAmount, Pause, PlanWeek, Refusal, ReviewDecision, Run, RunWeek, Settings, Synced, TableName, Topic,
} from '../types'
import type { screenOwn } from '../safety'
import { addDays, daysBetween, isDate, isTime, mondayOf } from './dates'
import { MAX_BOONS, WEEK_DAYS, amountFor, coverLimit, holidayCost, inStack, type Model } from './model'
import { openPlan, runIdOf, settle, setupOf } from './plan'
import { canCover, lightCostsBoon, restart, reviewEntries } from './views'

export interface Context {
  screenOwn: typeof screenOwn
  apply: (state: AppState, changes: Change[]) => AppState
  read: (state: AppState) => Model
}

const TOPICS: Topic[] = ['alcohol', 'smoking', 'fasting', 'food', 'workouts', 'prayer', 'money', 'phones', 'social']
const SAFETY_TOPIC = { alcohol: 'alcohol', smoking: 'smoking', fasting: 'fasting', workout: 'workouts' } as const

class Refused extends Error {
  constructor(readonly reason: Refusal) {
    super(reason)
  }
}
function need(ok: unknown, reason: Refusal = 'invalidInput'): asserts ok {
  if (!ok) throw new Refused(reason)
}

const filled = (text: unknown): text is string => typeof text === 'string' && text.trim() !== ''

const isOwnAmount = (a: OwnAmount | undefined): a is OwnAmount =>
  !!a && filled(a.text) && (a.target === undefined || (Number.isFinite(a.target) && a.target >= 0))

const isAmount = (a: Amount | undefined): a is Amount =>
  isOwnAmount(a) && Number.isInteger(a.activeDays) && a.activeDays >= 1 && a.activeDays <= WEEK_DAYS

/** An own amount as it is stored: the amount only (D30). */
const ownOnly = ({ text, target, unit }: OwnAmount): OwnAmount => ({ text, target, unit })

/** Nothing typed clears the detail. */
const detailOf = (detail: unknown) => {
  need(detail === undefined || (typeof detail === 'string' && detail.length <= 100))
  return detail?.trim() || undefined
}

const WORKOUT_DAYS = 4

const topics = (list: unknown): Topic[] => {
  need(Array.isArray(list) && list.every((t) => TOPICS.includes(t)))
  return [...new Set(list as Topic[])]
}

/** An ID built from the moment and the cause, so that two devices do not collide. */
function newId(prefix: string, now: Date, taken: Synced[]) {
  const base = `${prefix}:${now.getTime().toString(36)}`
  let id = base
  for (let n = 2; taken.some((r) => r.id === id); n++) id = `${base}-${n}`
  return id
}

/** What time did to the plan since the last command, and the facts after it. */
export function catchUp(context: Context, state: AppState): { past: Change[]; m: Model } {
  const m = context.read(state)
  const past = settle(m)
  return { past, m: past.length ? context.read(context.apply(state, past)) : m }
}

export function reduce(context: Context, state: AppState, command: Command, now: Date) {
  try {
    need(!Number.isNaN(now.getTime()) && command && typeof command === 'object')
    const { past, m } = catchUp(context, state)
    const changes = handle(context, m, command, now)
    // What follows from the command, such as a card for a week that is free now.
    const after = settle(context.read(context.apply(m.state, changes)))
    return { ok: true as const, changes: [...past, ...changes, ...after] }
  } catch (error) {
    if (error instanceof Refused) return { ok: false as const, reason: error.reason }
    throw error
  }
}

/** The model once the open review is answered. A card without a decision goes on. Undefined if no review is open. */
export function answerReview(context: Context, m: Model, decisions: ReviewDecision[], now: Date): Model | undefined {
  const weeks = m.weeksToReview()
  if (!weeks.length) return undefined
  const answers = reviewEntries(m, weeks).filter((e) => e.item.decide).map(({ run, item }): ReviewDecision => ({
    runId: run.id,
    next: decisions.find((d) => d.runId === run.id)?.next ?? 'keepGoing',
    habitScore: item.askHabit ? 5 : undefined,
  }))
  const changes = handle(context, m, { type: 'reviewWeek', weeks, decisions: answers }, now)
  return context.read(context.apply(m.state, changes))
}

function handle(context: Context, m: Model, command: Command, now: Date): Change[] {
  const { state, today, thisWeek, settings } = m
  const updatedAt = now.getTime()
  const changes: Change[] = []
  const put = <T extends TableName>(table: T, record: object) =>
    changes.push({ table, record: { ...record, updatedAt } as Synced })
  const patchSettings = (patch: Partial<Settings>) => put('settings', { ...settings, ...patch })
  const setUp = () => need(settings.adult && settings.startOn, 'notSetUp')

  const findRun = (id: string, ...states: Run['state'][]) => {
    const run = m.runs.find((r) => r.id === id && states.includes(m.stateOf(r)))
    need(run, 'unknownRun')
    return { run, challenge: m.challengeOf(run.challengeId)! }
  }

  /** The row of a day that can be changed (D47). */
  const openRow = (run: Run, date: string) => {
    need(isDate(date), 'invalidDates')
    const row = m.rowOn(run.id, date)
    need(date <= today && row && !m.closed.has(row.weekId), 'dayNotOpen')
    need(!m.pauseOn(date), 'paused')
    need(!m.awaitsSafety(run, date), 'needsSafetyCheck')
    need(m.isOpen(row, date), 'dayNotOpen')
    return { row, progress: m.progress(row), filled: m.progress(row).days[daysBetween(row.weekId, date)] }
  }

  /**
   * Writes down weeks a card lived through without a record, before something changes that they depend on.
   * With time 0, two devices write the same record, and it never wins a merge over something a person did.
   */
  const fillIn = (rows: RunWeek[]) => {
    for (const row of rows) changes.push({ table: 'runWeeks', record: { ...row, updatedAt: 0 } })
  }

  /** A person's own amount is free text, so it goes through the same word check (D8). */
  const checkLevel = (challenge: Challenge, level: Level, ownAmount: OwnAmount | undefined) => {
    need(level === 'light' || level === 'standard' || level === 'own')
    if (level !== 'own') return undefined
    need(isOwnAmount(ownAmount))
    const { name, title, standard } = challenge
    const amount: Amount = { ...ownOnly(ownAmount), activeDays: standard.activeDays }
    const screened = context.screenOwn({ name, title, standard: amount, light: amount })
    need(!screened.refusal, screened.refusal)
    need(!(challenge.safety === 'fasting' && /hour|stunde|\bstd\b/i.test(ownAmount.unit ?? '') && (ownAmount.target ?? 0) > 12), 'fastTooLong')
    return screened.safety
  }

  /** The record keeps this week in the year, also without a check-in (D29). */
  const stop = (run: Run) => {
    fillIn(m.missingRows(run.id))
    put('runs', { ...run, state: 'finished', endedOn: inStack(run, today) ? today : run.endedOn })
  }

  /** The card leaves before this week was used, so the planned card can have the week from its Monday on. */
  const leaveWeek = (run: Run) => {
    const row = m.rowOn(run.id, today)!
    const missing = m.missingRows(run.id)
    fillIn(missing.filter((r) => r !== row))
    if (!missing.includes(row)) put('runWeeks', { ...row, deleted: true })
    put('runs', { ...run, state: 'finished', endedOn: thisWeek })
  }

  const hide = (id: string) =>
    patchSettings({ hiddenChallenges: [...settings.hiddenChallenges.filter((other) => other !== id), id] })

  const plan = openPlan(m, updatedAt)
  /** Only a Monday of the plan that is still to come can get another card (D23). */
  const needOpenWeek = (monday: unknown) => {
    need(isDate(monday) && mondayOf(monday) === monday, 'invalidDates')
    need(monday > thisWeek, 'weekStarted')
    need(plan.covers(monday), 'invalidDates')
  }

  /** The run of this planned card, if it started. Its own week can change until its first check-in (D23). */
  const changeable = (week: PlanWeek) => {
    const run = m.runs.find((r) => r.id === runIdOf(week.id, week.challengeId))
    need(run ? m.canSwap(run) : !week.outcome, 'weekStarted')
    return run
  }

  /** The card as the command sets it up. Without a level, as it was saved, or else the standard version. */
  const cardOf = (command: { level?: Level } & Omit<CardSetup, 'level'>): CardSetup => {
    const { challengeId, level, ownAmount, cue } = command
    const reason = m.blocked(challengeId)
    need(!reason, reason)
    if (level === undefined) return plan.savedSetup(challengeId)
    checkLevel(m.challengeOf(challengeId)!, level, ownAmount)
    need(cue === undefined || isCue(cue))
    return { challengeId, level, ownAmount: level === 'own' ? ownOnly(ownAmount!) : undefined, cue, detail: detailOf(command.detail) }
  }

  /** The challenge can have the place of this run beside the other cards of this week. */
  const needPlace = (challengeId: string, run: Run) => {
    const challenge = m.challengeOf(challengeId)!
    const others = plan.runsOn(thisWeek).filter((r) => r !== run)
    need(!m.clash(challenge, others), 'fastAndWorkout')
    need(m.fits(challenge, others), challenge.food ? 'oneFoodCard' : 'alreadyRunning')
  }

  for (const run of m.overruled) put('runs', run)

  switch (command.type) {
    case 'completeSetup': {
      need(!settings.adult || !settings.startOn, 'notAllowed')
      need(filled(command.country) && (command.seed === undefined || Number.isSafeInteger(command.seed)))
      patchSettings({
        adult: true, startOn: today === thisWeek ? today : addDays(thisWeek, WEEK_DAYS), country: command.country,
        hiddenTopics: topics(command.hiddenTopics), planSeed: command.seed ?? updatedAt,
      })
      break
    }

    case 'updateSettings': {
      const { country, hiddenTopics, eveningTime } = command.patch ?? {}
      need(country === undefined || filled(country))
      need(eveningTime === undefined || isTime(eveningTime))
      patchSettings({
        ...(country !== undefined && { country }),
        ...(eveningTime !== undefined && { eveningTime }),
        ...(hiddenTopics !== undefined && { hiddenTopics: topics(hiddenTopics) }),
      })
      // A topic that is hidden now leaves the coming weeks, also where the person chose the card. A card on a hidden
      // topic can still be planned afterwards.
      const hidden = (hiddenTopics ?? []).filter((topic) => !settings.hiddenTopics.includes(topic))
      for (const { id, challengeId } of plan.coming()) {
        if (m.challengeOf(challengeId)!.topics.some((topic) => hidden.includes(topic))) plan.clear(id)
      }
      break
    }

    case 'hideChallenge':
    case 'unhideChallenge': {
      need(m.all.some((c) => c.id === command.challengeId), 'unknownChallenge')
      if (command.type === 'hideChallenge') hide(command.challengeId)
      else {
        patchSettings({ hiddenChallenges: settings.hiddenChallenges.filter((id) => id !== command.challengeId) })
        if (command.restore) plan.restore(command.restore)
      }
      break
    }

    case 'planCard': {
      setUp()
      const { week } = command
      const own = week === thisWeek ? plan.week(week) : undefined
      if (!own) needOpenWeek(week)
      const run = own && changeable(own)
      const card = cardOf(command)
      if (own && run) {
        needPlace(card.challengeId, run)
        leaveWeek(run)
        plan.take(own, card)
      } else plan.put(week, { ...card, chosen: true, joins: plan.week(week)?.joins })
      break
    }

    case 'swapCard': {
      setUp()
      const { run } = findRun(command.runId, 'active')
      need(!m.pauseOn(today), 'paused')
      need(m.canSwapForBoon(run), 'weekStarted')
      const card = cardOf(command)
      needPlace(card.challengeId, run)
      need(m.balance > 0, 'noBoons')
      need(command.cleared === true || !m.safetyKinds(card).length, 'needsSafetyCheck')
      stop(run)
      plan.takeOver(run, card)
      put('boons', { id: `swap:${thisWeek}`, kind: 'swap', amount: -1, date: today, runId: runIdOf(thisWeek, card.challengeId) })
      break
    }

    case 'swapWeek': {
      setUp()
      const week = plan.week(command.week)
      need(week, 'invalidDates')
      const { id, challengeId, joins, skipped = [] } = week
      const run = changeable(week)
      const beside = joins ? plan.runsOn(id).filter((r) => r !== run) : []
      // Once every other card was swapped away, they come round again.
      let not = [...skipped, challengeId]
      if (!plan.pick(id, { not, beside })) not = [challengeId]
      const card = plan.pick(id, { not, beside })
      need(card, 'noOtherCard')
      if (run) leaveWeek(run)
      // The person asked for another card, so this one counts as chosen (D74). Not one with a safety check: chance picked it,
      // so it needs an answer or “Keep this card” first (D73).
      // Nor one that only fills the place of a card the person took out (D89).
      const chosen = (!command.remove && !m.safetyKinds(card).length) || undefined
      plan.put(id, { ...card, ...(chosen && { chosen }), joins, skipped: not })
      break
    }

    case 'keepWeek': {
      setUp()
      needOpenWeek(command.week)
      const week = plan.week(command.week)
      need(week, 'invalidDates')
      plan.put(week.id, { ...week, chosen: true })
      break
    }

    case 'exchangeWeeks': {
      setUp()
      need(Array.isArray(command.weeks) && command.weeks.length === 2)
      command.weeks.forEach(needOpenWeek)
      const [a, b] = command.weeks.map(plan.week)
      need(a && b && a !== b, 'invalidDates')
      // The person moved the first card. A random card that changes places with it stays random. The question for a
      // planned card is asked again before its new Monday.
      plan.put(b.id, { ...setupOf(a), chosen: true, joins: b.joins })
      plan.put(a.id, { ...setupOf(b), chosen: b.chosen, joins: a.joins })
      break
    }

    case 'bringBack': {
      setUp()
      const { run } = findRun(command.runId, 'kept')
      need(m.offeredBack(run), 'alreadyDone')
      plan.join(m.nextMonday, run)
      break
    }

    case 'saveOwn': {
      const input = command.challenge
      need(input && filled(input.name) && filled(input.title))
      need(['body', 'without', 'mind', 'people'].includes(input.suit))
      need(['tap', 'atLeast', 'atMost', 'timer', 'write', 'person'].includes(input.checkType))
      need(isAmount(input.standard) && isAmount(input.light))
      const old = command.id === undefined ? undefined : m.own.find((c) => c.id === command.id)
      need(command.id === undefined || old, 'unknownChallenge')
      const screened = context.screenOwn(input)
      need(!screened.refusal, screened.refusal)
      const safety = screened.safety ?? input.safety
      const running = m.runs.filter((r) => r.challengeId === old?.id && !m.replaced(r) && m.stateOf(r) !== 'finished')
      // An edit must not slip a safety check past a card that already runs.
      need(!running.length || !safety || safety === old?.safety, 'needsSafetyCheck')
      const challenge: Challenge = {
        ...input,
        id: old?.id ?? newId('own', now, m.state.own),
        source: 'own',
        safety,
        topics: [...new Set([...topics(input.topics), ...(safety ? [SAFETY_TOPIC[safety]] : [])])],
        workout: input.workout || safety === 'workout',
        boonCover: input.boonCover && safety !== 'smoking',
      }
      need(
        !challenge.workout || Math.max(challenge.standard.activeDays, challenge.light.activeDays) <= WORKOUT_DAYS,
        'tooManyWorkoutDays',
      )
      // A running or kept card must not turn into a workout beside a fast (D20).
      const others = [...m.stackOn(today), ...m.keptOnes()].filter((r) => r.challengeId !== old?.id)
      need(!running.length || old?.workout || !challenge.workout || !m.clash(challenge, others), 'fastAndWorkout')
      for (const run of running) fillIn(m.missingRows(run.id))
      put('own', challenge)
      // Another check needs its own answer before the card starts.
      for (const week of plan.coming()) {
        if (week.challengeId === old?.id && safety !== old.safety) plan.put(week.id, { ...week, cleared: undefined })
      }
      break
    }

    case 'deleteOwn': {
      const old = m.own.find((c) => c.id === command.id)
      need(old, 'unknownChallenge')
      const mine = m.runs.filter((r) => r.challengeId === old.id)
      need(!mine.some((r) => !m.replaced(r) && m.stateOf(r) !== 'finished'), 'alreadyRunning')
      // Past weeks keep their name and suit, so a card that was ever taken stays on record.
      put('own', mine.length ? { ...old, removed: true } : { ...old, deleted: true })
      break
    }

    case 'checkIn': {
      setUp()
      const { run, challenge } = findRun(command.runId, 'active', 'finished', 'kept')
      const { date, rest, value, text, person } = command
      const { row, progress, filled: before } = openRow(run, date)
      need(!before, 'alreadyDone')
      const id = `${run.id}:${date}`
      if (rest) {
        need(progress.spare > 0, 'noRestDays')
        put('checkIns', { id, runId: run.id, date, rest: true })
        break
      }
      need(!row.amount.asks || run.detail, 'needsDetail')
      need(!challenge.evening || challenge.morning || date < today || m.time >= settings.eveningTime, 'tooEarlyInDay')
      const { target } = row.amount
      need(value === undefined || (Number.isFinite(value) && value >= 0))
      need(value === undefined || target === undefined || challenge.checkType !== 'atLeast' || value >= target)
      need(value === undefined || target === undefined || challenge.checkType !== 'atMost' || value <= target)
      need((text === undefined || typeof text === 'string') && (person === undefined || typeof person === 'string'))
      put('checkIns', { id, runId: run.id, date, value, text, person })
      break
    }

    case 'undoCheckIn': {
      setUp()
      const { run } = findRun(command.runId, 'active', 'finished', 'kept')
      openRow(run, command.date)
      const existing = m.checkIns.find((c) => c.id === `${run.id}:${command.date}`)
      need(existing)
      put('checkIns', { ...existing, deleted: true })
      break
    }

    case 'coverDay': {
      setUp()
      const { run, challenge } = findRun(command.runId, 'active', 'finished', 'kept')
      const { date } = command
      need(challenge.boonCover, 'cannotCover')
      const { row, progress, filled: before } = openRow(run, date)
      need(date < today, 'dayNotOpen')
      need(!before, 'alreadyDone')
      need(progress.spare <= 0, 'restDaysLeft')
      need(m.balance > 0, 'noBoons')
      need(progress.covered < coverLimit(row.amount.activeDays), 'coverLimit')
      need(canCover(m, row, progress), 'cannotCover')
      put('boons', { id: `cover:${run.id}:${date}`, kind: 'cover', amount: -1, date, runId: run.id })
      break
    }

    case 'restartWeek': {
      setUp()
      const { run } = findRun(command.runId, 'active')
      const row = m.rowOn(run.id, today)
      const days = row && restart(m, row)
      need(days, 'cannotCover')
      need(m.balance > 0, 'noBoons')
      for (const date of days.rest) put('checkIns', { id: `${run.id}:${date}`, runId: run.id, date, rest: true })
      // One boon for all of them.
      days.cover.forEach((date, i) =>
        put('boons', { id: `cover:${run.id}:${date}`, kind: 'cover', amount: i === 0 ? -1 : 0, date, runId: run.id }),
      )
      break
    }

    case 'changeLevel': {
      const { run, challenge } = findRun(command.runId, 'active')
      const screened = checkLevel(challenge, command.level, command.ownAmount)
      need(!screened || screened === challenge.safety, 'needsSafetyCheck')
      const { level } = command
      const next: Run = { ...run, level, ownAmount: level === 'own' ? ownOnly(command.ownAmount!) : undefined }
      fillIn(m.missingRows(run.id))
      put('runs', next)
      // Light starts now, in this week only (D4). Everything else waits for the next one.
      const row = m.rowOn(run.id, today)
      if (row && !m.closed.has(row.weekId) && level === 'light' && row.level !== 'light') {
        put('runWeeks', { ...row, level, amount: amountFor(challenge, next), switchedToLight: lightCostsBoon(m, row) || undefined })
      }
      break
    }

    case 'changeCue': {
      const { run } = findRun(command.runId, 'active', 'kept')
      need(command.cue === undefined || isCue(command.cue))
      put('runs', { ...run, cue: command.cue })
      break
    }

    case 'changeDetail': {
      const { run } = findRun(command.runId, 'active', 'kept')
      put('runs', { ...run, detail: detailOf(command.detail) })
      break
    }

    case 'stopRun': {
      stop(findRun(command.runId, 'active', 'kept').run)
      break
    }

    case 'answerSafety': {
      setUp()
      need(typeof command.suitable === 'boolean')
      const week = plan.asking().find((w) => runIdOf(w.id, w.challengeId) === command.runId)
      if (week) {
        if (command.suitable) plan.put(week.id, { ...week, cleared: true, unanswered: undefined })
        else hide(week.challengeId)
        break
      }
      const { run } = findRun(command.runId, 'active', 'kept')
      need(!m.pauseOn(today), 'paused')
      need(m.asksSafety(run), 'alreadyDone')
      if (command.suitable) {
        if (run.asksFirst) put('runs', { ...run, asksFirst: undefined })
        // Only the latest pause is noted: it stands for the ones before it.
        const last = m.unanswered(run).sort((a, b) => a.backOn!.localeCompare(b.backOn!)).at(-1)
        if (last) put('clearances', { id: `${run.id}:${last.id}`, runId: run.id, pauseId: last.id })
      } else {
        // Before its first check-in of the week, the planned card takes over from this Monday (D52).
        const row = m.rowOn(run.id, today)
        if (row && m.stateOf(run) === 'active' && !m.isUsed(row)) leaveWeek(run)
        else stop(run)
        hide(run.challengeId)
      }
      break
    }

    case 'reviewWeek': {
      setUp()
      need(!m.reviewHeld(), 'needsSafetyCheck')
      const weeks = m.weeksToReview()
      need(weeks.length, 'weekNotOver')
      need(Array.isArray(command.weeks) && Array.isArray(command.decisions))
      need(command.weeks.join() === weeks.join(), 'reviewChanged')
      const entries = reviewEntries(m, weeks)
      const decisions = new Map(command.decisions.map((d) => [d?.runId, d]))
      need(decisions.size === command.decisions.length)
      need(command.decisions.every((d) => entries.some((e) => e.item.decide && e.run.id === d?.runId)), 'unknownRun')

      for (const { run, rows, item } of entries) {
        for (const row of rows) put('runWeeks', row)
        for (const week of item.weeks) {
          if (week.earnsBoon) put('boons', { id: `earned:${week.weekId}:${run.id}`, kind: 'earned', amount: 1, date: today })
        }
        if (!item.decide) continue

        const decision = decisions.get(run.id)
        need(decision, 'missingDecision')
        const { next, level, ownAmount, habitScore } = decision
        need(next === 'keepGoing' || next === 'finish' || next === 'keep')
        need(habitScore === undefined || [1, 2, 3, 4, 5].includes(habitScore))
        need(!(item.askHabit && next !== 'finish' && habitScore === undefined), 'habitScoreNeeded')
        need(next !== 'keep' || (item.askHabit && habitScore! >= 3), 'habitNotReady') // D6

        // A late answer finds the next week already running. Once that week is used, it goes on unchanged and the
        // answer waits for the next Monday. Otherwise it counts from this Monday (D52).
        const running = weeks.includes(thisWeek) ? undefined : m.rowOn(run.id, today)
        const inUse = m.isUsed(running)
        const missing = m.missingRows(run.id).filter((row) => !weeks.includes(row.weekId))
        const recorded = running && !missing.includes(running)

        if (next !== 'keepGoing') {
          const state = next === 'keep' ? 'kept' : 'finished'
          put('runs', { ...run, state, endedOn: inUse ? addDays(thisWeek, WEEK_DAYS) : today })
          if (recorded && !inUse) put('runWeeks', { ...running, deleted: true })
          continue
        }
        const updated: Run = { ...run }
        if (level !== undefined) {
          const { challenge } = item.card
          const screened = checkLevel(challenge, level, ownAmount)
          need(!screened || screened === challenge.safety, 'needsSafetyCheck')
          updated.level = level
          updated.ownAmount = level === 'own' ? ownOnly(ownAmount!) : undefined
          fillIn(missing.filter((row) => inUse || row !== running))
          if (recorded && !inUse) put('runWeeks', { ...running, level, amount: amountFor(challenge, updated), switchedToLight: undefined })
        }
        if (item.askHabit) updated.askHabitAt = item.goodWeeksAfter + 2
        put('runs', updated)
      }
      for (const id of weeks) put('weeks', { id, reviewedOn: today })
      if (command.add !== undefined) {
        const answered = openPlan(context.read(context.apply(state, changes)), updatedAt)
        const { week, what, card } = answered.next(true)
        need(what === 'offer' && card!.challenge.id === command.add, 'reviewChanged')
        answered.join(week, answered.savedSetup(command.add))
        need(!answered.mustAnswer(answered.week(week)!), 'needsSafetyCheck')
        changes.push(...answered.changes())
      }
      // Badges come with the answer, never before (D48).
      for (const id of context.read(context.apply(state, changes)).newBadges()) put('badges', { id, earnedOn: today })
      break
    }

    case 'keptCheck': {
      const { run } = findRun(command.runId, 'kept')
      need(typeof command.stillDoing === 'boolean')
      need(!m.pauseOn(today), 'paused')
      need(m.keptDue(run), 'alreadyDone')
      put('keptChecks', { id: `${run.id}:${thisWeek}`, runId: run.id, date: today, stillDoing: command.stillDoing })
      break
    }

    case 'startPause': {
      setUp()
      need(command.kind === 'holiday' || command.kind === 'health')
      need(isDate(command.from) && command.from >= today, 'invalidDates')
      need(command.backOn === undefined ? command.kind === 'health' : isDate(command.backOn), 'invalidDates')
      // A day that is already checked in stays a day of the week.
      const from =
        command.from === today && m.checkIns.some((c) => c.date === today) ? addDays(today, 1) : command.from
      const { backOn, kind } = command
      need(backOn === undefined || backOn > from, 'invalidDates')
      // A pause that was ended on its first day covers no day and overlaps nothing.
      const never = '9999-12-31'
      need(
        !m.pauses.some((p) => p.from !== p.backOn && from < (p.backOn ?? never) && p.from < (backOn ?? never)),
        'paused',
      )
      const pause: Omit<Pause, 'updatedAt'> = { id: newId('pause', now, m.state.pauses), kind, from, backOn }
      if (kind === 'holiday') {
        const length = daysBetween(from, backOn!)
        need(length <= 14, 'pauseTooLong')
        need(
          !m.pauses.some((p) => p.kind === 'holiday' && p.backOn! >= from && p.from <= backOn!),
          'invalidDates',
        )
        const cost = holidayCost(from, backOn!)
        need(m.balance >= cost, 'noBoons')
        put('boons', { id: `pause:${pause.id}`, kind: 'pause', amount: -cost, date: today, pauseId: pause.id })
      }
      put('pauses', pause)
      break
    }

    case 'endPause': {
      // The pause that is on, or else the next one that is planned.
      const pause = m.pauseOn(today) ?? m.pauses.find((p) => p.from > today)
      need(pause, 'notPaused')
      const begun = pause.from <= today
      put('pauses', begun ? { ...pause, backOn: today } : { ...pause, deleted: true })
      const paid = -(m.boons.find((b) => b.id === `pause:${pause.id}`)?.amount ?? 0)
      // Up to 7 days cost one boon, however early the pause ends (D28).
      const used = begun ? Math.max(1, holidayCost(pause.from, today)) : 0
      const refund = Math.min(paid - used, MAX_BOONS - m.balance)
      if (refund > 0) {
        put('boons', { id: `refund:${pause.id}`, kind: 'pause', amount: refund, date: today, pauseId: pause.id })
      }
      break
    }

    case 'savePerson': {
      const old = m.state.people.find((p) => p.id === command.id && !p.deleted)
      need(command.id === undefined || old)
      const { name, kind, phone } = command.person ?? {}
      need(filled(name) && (kind === 'friend' || kind === 'relative' || kind === 'other'))
      need(phone === undefined || typeof phone === 'string')
      put('people', { id: old?.id ?? newId('person', now, m.state.people), name: name.trim(), kind, phone })
      break
    }

    case 'saveOuting': {
      const old = m.state.outings.find((o) => o.id === command.id && !o.deleted)
      need(command.id === undefined || old)
      const { what, date, time, withWhom } = command.outing ?? {}
      need(filled(what) && (time === undefined || isTime(time)))
      need(withWhom === undefined || typeof withWhom === 'string')
      need(isDate(date), 'invalidDates')
      put('outings', { id: old?.id ?? newId('outing', now, m.state.outings), what: what.trim(), date, time, withWhom })
      break
    }

    case 'deletePerson':
    case 'deleteOuting': {
      const table = command.type === 'deletePerson' ? 'people' : 'outings'
      const old = m.state[table].find((r) => r.id === command.id && !r.deleted)
      need(old)
      put(table, { ...old, deleted: true })
      break
    }

    default:
      need(false)
  }
  return [...changes, ...plan.changes()]
}

function isCue(cue: { text: string; time?: string }) {
  return !!cue && filled(cue.text) && (cue.time === undefined || isTime(cue.time))
}
