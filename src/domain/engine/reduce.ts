/** Every command, turned into the records it changes. Nothing here reads the clock or changes its input. */
import type {
  Amount, AppState, BadgeKind, Challenge, Change, Command, Level, LocalDate, Pause, Refusal, Run, RunWeek,
  Settings, Synced, TableName, Topic, Week,
} from '../types'
import type { screenOwn } from '../safety'
import { addDays, daysBetween, isDate, isTime, later } from './dates'
import { MAX_BOONS, amountFor, type Model } from './model'
import { dayFacts, reviewItems } from './views'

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

const isAmount = (a: Amount | undefined): a is Amount =>
  !!a && filled(a.text) && Number.isInteger(a.days) && a.days >= 1 && a.days <= 7 &&
  (a.target === undefined || (Number.isFinite(a.target) && a.target >= 0))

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

export function reduce(context: Context, state: AppState, command: Command, now: Date) {
  try {
    need(!Number.isNaN(now.getTime()) && command && typeof command === 'object')
    const changes = handle(context, state, command, now)
    // Badges are awarded in the same call as what earned them.
    const after = context.read(context.apply(state, changes))
    for (const kind of after.newBadges()) changes.push(badge(kind, after.today, now))
    return { ok: true as const, changes }
  } catch (error) {
    if (error instanceof Refused) return { ok: false as const, reason: error.reason }
    throw error
  }
}

const badge = (kind: BadgeKind, earnedOn: LocalDate, now: Date): Change => ({
  table: 'badges',
  record: { id: kind, earnedOn, updatedAt: now.getTime() } as Synced,
})

function handle(context: Context, state: AppState, command: Command, now: Date): Change[] {
  const m = context.read(state)
  const { today, open, settings } = m
  const updatedAt = now.getTime()
  const changes: Change[] = []
  const put = <T extends TableName>(table: T, record: object) =>
    changes.push({ table, record: { ...record, updatedAt } as Synced })
  const patchSettings = (patch: Partial<Settings>) => put('settings', { ...settings, ...patch })
  const setUp = () => need(settings.adult && settings.startOn, 'notSetUp')

  const findRun = (id: string, ...states: Run['state'][]) => {
    const found = m.runs.find((r) => r.id === id && states.includes(r.state))
    const challenge = found && m.challengeOf(found.challengeId)
    need(found && challenge, 'unknownRun')
    return { run: found, challenge }
  }

  /** The run's row in the open week, if the card has joined it. */
  const rowOf = (runId: string) => m.runWeeks.find((rw) => rw.weekId === open?.id && rw.runId === runId)

  /** A person's own amount is free text, so it goes through the same word check (D8). */
  const checkLevel = (challenge: Challenge, level: Level, ownAmount: Amount | undefined) => {
    need(level === 'light' || level === 'standard' || level === 'own')
    if (level !== 'own') return undefined
    need(isAmount(ownAmount))
    const { name, title } = challenge
    const screened = context.screenOwn({ name, title, standard: ownAmount, light: ownAmount })
    need(!screened.refusal, screened.refusal)
    need(!(challenge.safety === 'fasting' && /hour/i.test(ownAmount.unit ?? '') && (ownAmount.target ?? 0) > 12), 'fastTooLong')
    return screened.safety
  }

  const addRunWeek = (week: Week, run: Run, challenge: Challenge) => {
    const row: Omit<RunWeek, 'updatedAt'> = {
      id: `${week.id}:${run.id}`, weekId: week.id, runId: run.id, amount: amountFor(challenge, run), level: run.level,
    }
    put('runWeeks', row)
  }

  /** Starts a week for these runs. A card that had been waiting gets its real start date. */
  const startWeek = (index: number, startedOn: LocalDate, runs: Run[]) => {
    const week: Week = { id: `week:${index}`, index, startedOn, updatedAt }
    put('weeks', week)
    for (const run of runs) {
      const challenge = m.challengeOf(run.challengeId)
      if (!challenge) continue
      const begun = m.runWeeks.some((rw) => rw.runId === run.id)
      put('runs', begun ? run : { ...run, startedOn })
      addRunWeek(week, run, challenge)
    }
  }

  switch (command.type) {
    case 'completeSetup': {
      need(!settings.adult || !settings.startOn, 'notAllowed')
      need(filled(command.country))
      need(isDate(command.startOn) && command.startOn >= today, 'invalidDates')
      patchSettings({
        adult: true, startOn: command.startOn, country: command.country, hiddenTopics: topics(command.hiddenTopics),
      })
      if (!m.boons.some((b) => b.id === 'start')) {
        put('boons', { id: 'start', kind: 'start', amount: 1, date: command.startOn })
      }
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
      break
    }

    case 'hideChallenge':
    case 'unhideChallenge': {
      need(m.all.some((c) => c.id === command.challengeId), 'unknownChallenge')
      const others = settings.hiddenChallenges.filter((id) => id !== command.challengeId)
      patchSettings({
        hiddenChallenges: command.type === 'hideChallenge' ? [...others, command.challengeId] : others,
      })
      break
    }

    case 'takeCard': {
      const reason = m.blocked(command.challengeId)
      need(!reason, reason)
      const challenge = m.all.find((c) => c.id === command.challengeId)!
      const screened = checkLevel(challenge, command.level, command.ownAmount)
      need(!(challenge.safety || screened) || command.safetyPassed === true, 'needsSafetyCheck')
      need(command.cue === undefined || isCue(command.cue))
      // Day 1 or earlier joins the open week. Later, the card waits for the next one.
      const joins = open && !m.weekDays(open).some((d) => d < today)
      const run: Run = {
        id: newId(`run`, now, m.state.runs),
        updatedAt,
        challengeId: challenge.id,
        level: command.level,
        ownAmount: command.level === 'own' ? command.ownAmount : undefined,
        cue: command.cue,
        startedOn: !open ? m.nextStart() : joins ? open.startedOn : later(today, m.dayAfter(open)),
        state: 'active',
        askHabitAt: 10,
      }
      if (!open) startWeek(m.nextIndex, run.startedOn, [run])
      else {
        put('runs', run)
        if (joins) addRunWeek(open, run, challenge)
      }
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
      const running = m.runs.filter((r) => r.challengeId === old?.id && r.state !== 'finished')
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
      // A running or kept card must not turn into a workout beside a fast (D20).
      need(!running.length || old?.workout || !challenge.workout || !m.clashes(challenge), 'fastAndWorkout')
      put('own', challenge)
      if (open && open.startedOn > today) {
        for (const run of running) if (rowOf(run.id)) put('runWeeks', { ...rowOf(run.id), amount: amountFor(challenge, run) })
      }
      break
    }

    case 'deleteOwn': {
      const old = m.own.find((c) => c.id === command.id)
      need(old, 'unknownChallenge')
      need(!m.runs.some((r) => r.challengeId === old.id && r.state !== 'finished'), 'alreadyRunning')
      put('own', { ...old, deleted: true })
      break
    }

    case 'checkIn':
    case 'undoCheckIn': {
      setUp()
      const { run, challenge } = findRun(command.runId, 'active')
      const date = command.date
      need(isDate(date), 'invalidDates')
      const yesterday = date === addDays(today, -1)
      need(date === today || yesterday, 'dayNotOpen')
      need(!yesterday || now.getHours() < 12, 'tooLateForYesterday')
      need(!m.pauseOn(date), 'paused')
      const row = rowOf(run.id)
      need(open && row && m.weekDays(open).includes(date), 'dayNotOpen')
      const id = `${run.id}:${date}`
      const existing = m.checkIns.find((c) => c.id === id)

      if (command.type === 'undoCheckIn') {
        need(existing)
        put('checkIns', { ...existing, deleted: true })
        break
      }

      const f = dayFacts(m, row, challenge)
      need(!f.filled.has(date) && f.p.count < f.p.needed, 'alreadyDone')
      need(!challenge.evening || yesterday || m.time >= settings.eveningTime, 'tooEarlyInDay')
      const { value, text, person } = command
      const { target } = row.amount
      need(value === undefined || (Number.isFinite(value) && value >= 0))
      need(value === undefined || target === undefined || challenge.checkType !== 'atLeast' || value >= target)
      need(value === undefined || target === undefined || challenge.checkType !== 'atMost' || value <= target)
      need((text === undefined || typeof text === 'string') && (person === undefined || typeof person === 'string'))
      put('checkIns', { id, runId: run.id, weekId: row.weekId, date, value, text, person })

      // Comeback: the day before this one, pauses aside, was missed.
      let before = addDays(date, -1)
      for (let pause = m.pauseOn(before); pause; pause = m.pauseOn(before)) before = addDays(pause.from, -1)
      const missedDayBefore = m.runWeeks.some((rw) => {
        const week = rw.runId === run.id && m.weeks.find((w) => w.id === rw.weekId)
        if (!week) return false
        const days = m.weekDays(week)
        const n = days.indexOf(before)
        const p = m.progress(rw)
        if (n < 0 || p.done.includes(before)) return false
        const missedAfter = (k: number) =>
          Math.max(0, p.needed - days.slice(0, k + 1).filter((d) => p.done.includes(d)).length - (6 - k))
        return missedAfter(n) > missedAfter(n - 1)
      })
      if (missedDayBefore && !m.state.badges.some((b) => b.id === 'comeback' && !b.deleted)) {
        changes.push(badge('comeback', today, now))
      }
      break
    }

    case 'coverDay': {
      setUp()
      const { run, challenge } = findRun(command.runId, 'active')
      const date = command.date
      need(isDate(date), 'invalidDates')
      need(challenge.boonCover, 'cannotCover')
      need(!m.pauseOn(date), 'paused')
      const row = rowOf(run.id)
      need(open && row, 'dayNotOpen')
      const f = dayFacts(m, row, challenge)
      need(f.past.includes(date), 'dayNotOpen')
      need(!f.filled.has(date), 'alreadyDone')
      need(f.missed > 0, 'nothingMissed')
      need(m.balance > 0, 'noBoons')
      need(f.coverable.includes(date), 'coverLimit')
      put('boons', { id: `cover:${run.id}:${date}`, kind: 'cover', amount: -1, date, runId: run.id, weekId: row.weekId })
      break
    }

    case 'changeLevel': {
      const { run, challenge } = findRun(command.runId, 'active')
      const screened = checkLevel(challenge, command.level, command.ownAmount)
      need(!screened || screened === challenge.safety, 'needsSafetyCheck')
      const next: Run = { ...run, level: command.level, ownAmount: command.level === 'own' ? command.ownAmount : undefined }
      put('runs', next)
      const row = rowOf(run.id)
      // A week that is over is never changed, or a short week could be made good afterwards.
      if (!open || !row || m.reviewDue()) break
      const begun = open.startedOn <= today
      if (begun && (command.level !== 'light' || row.level === 'light')) break // applies from the next week
      put('runWeeks', {
        ...row, level: next.level, amount: amountFor(challenge, next), ...(begun && { switchedToLight: true }), // D4
      })
      break
    }

    case 'changeCue': {
      const { run } = findRun(command.runId, 'active', 'kept')
      need(command.cue === undefined || isCue(command.cue))
      put('runs', { ...run, cue: command.cue })
      break
    }

    case 'stopRun': {
      const { run } = findRun(command.runId, 'active', 'kept')
      const row = rowOf(run.id)
      need(!row || !m.reviewDue(), 'reviewFirst')
      put('runs', { ...run, state: 'finished', endedOn: today })
      if (!open || !row) break
      put('runWeeks', { ...row, deleted: true })
      if (m.openRows().length > 1) break
      // Nothing is left in this week. Cards that were waiting start a new one now.
      put('weeks', { ...open, deleted: true })
      const waiting = m.activeRuns().filter((r) => r.id !== run.id)
      // With a second unreviewed week left by a merge, that one is now the open week.
      if (waiting.length && !m.strays.length) startWeek(open.index, m.nextStart(), waiting)
      break
    }

    case 'reviewWeek': {
      setUp()
      need(open && m.reviewDue(), 'weekNotOver')
      need(Array.isArray(command.decisions))
      const items = reviewItems(m)
      const decisions = new Map(command.decisions.map((d) => [d?.runId, d]))
      need(decisions.size === command.decisions.length)
      need(command.decisions.every((d) => items.some((i) => i.run.id === d?.runId)), 'unknownRun')

      const goingOn: Run[] = []
      for (const { run, runWeek, item } of items) {
        const decision = decisions.get(run.id)
        need(decision, 'missingDecision')
        const { next, level, ownAmount, habitScore } = decision
        need(next === 'keepGoing' || next === 'finish' || next === 'keep')
        need(habitScore === undefined || [1, 2, 3, 4, 5].includes(habitScore))
        need(!(item.askHabit && next !== 'finish' && habitScore === undefined), 'habitScoreNeeded')
        need(next !== 'keep' || (item.askHabit && habitScore! >= 3), 'habitNotReady') // D6

        put('runWeeks', { ...runWeek, result: item.result })
        if (item.earnsBoon) {
          put('boons', { id: `earned:${runWeek.id}`, kind: 'earned', amount: 1, date: today })
        }
        if (next === 'keepGoing') {
          const updated: Run = { ...run }
          if (level !== undefined) {
            const screened = checkLevel(item.card.challenge, level, ownAmount)
            need(!screened || screened === item.card.challenge.safety, 'needsSafetyCheck')
            updated.level = level
            updated.ownAmount = level === 'own' ? ownAmount : undefined
          }
          if (item.askHabit) updated.askHabitAt = item.goodWeeksAfter + 2
          goingOn.push(updated)
          put('runs', updated)
        } else {
          put('runs', { ...run, state: next === 'keep' ? 'kept' : 'finished', endedOn: today })
        }
      }
      put('weeks', { ...open, reviewedOn: today })
      // Weeks a merge left unreviewed are closed with their results, without new boons.
      for (const stray of m.strays) {
        put('weeks', { ...stray, reviewedOn: today })
        for (const row of m.runWeeksOf(stray)) put('runWeeks', row)
      }
      goingOn.push(...m.activeRuns().filter((r) => !items.some((i) => i.run.id === r.id)))
      if (goingOn.length) startWeek(m.nextIndex, later(today, m.dayAfter(open)), goingOn)
      break
    }

    case 'keptCheck': {
      const { run } = findRun(command.runId, 'kept')
      need(typeof command.stillDoing === 'boolean')
      need(!m.pauseOn(today), 'paused')
      need(!m.reviewDue(), 'reviewFirst')
      need(m.keptDue(run), 'alreadyDone')
      // Filed under the latest week. If no new week has started since the last answer, this one replaces it (D21).
      const weekId = m.weeks.at(-1)!.id
      put('keptChecks', { id: `${run.id}:${weekId}`, runId: run.id, weekId, date: today, stillDoing: command.stillDoing })
      break
    }

    case 'startPause': {
      setUp()
      need(command.kind === 'holiday' || command.kind === 'health')
      need(!m.reviewDue(), 'reviewFirst')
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
        const cost = Math.ceil(length / 7)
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
      const used = !begun ? 0 : daysBetween(pause.from, today) >= 7 ? 2 : 1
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
  return changes
}

function isCue(cue: { text: string; time?: string }) {
  return !!cue && filled(cue.text) && (cue.time === undefined || isTime(cue.time))
}
