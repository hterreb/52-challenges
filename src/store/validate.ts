import type {
  Amount, AppState, Badge, BadgeKind, BoonEntry, CheckIn, Clearance, Cue, KeptCheck, Outing, OwnAmount, OwnChallenge, Pause, Person,
  PlanWeek, Run, RunWeek, SavedCard, Settings, Synced, TableName, Topic, Week,
} from '../domain/types'
import { isDate, mondayOf } from '../domain/engine/dates'
import { now } from './clock'
import { TABLES } from './db'
import { renewCards } from './renew'

/*
 * Data from a file or from sync is hostile. Every field is checked and unknown fields are dropped.
 * The limits are wide on purpose: the app must never refuse its own backup.
 */

class Invalid extends Error {}

function ensure(ok: unknown, what: string): asserts ok {
  if (!ok) throw new Invalid(what)
}

type Check<T> = (value: unknown) => T
type Optional<T> = Check<T> & { optional: true }
/** One check for each field, so that a new field in types.ts fails the typecheck here. */
type Shape<T> = {
  [K in keyof Omit<T, 'deleted'>]-?: undefined extends T[K & keyof T]
    ? Optional<Exclude<T[K & keyof T], undefined>>
    : Check<T[K & keyof T]>
}

const optional = <T>(check: Check<T>): Optional<T> =>
  Object.assign((value: unknown) => check(value), { optional: true as const })

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const object = <T>(shape: Shape<T>): Check<T> => (value) => {
  ensure(isObject(value), 'object')
  const out: Record<string, unknown> = {}
  for (const [key, check] of Object.entries(shape as Record<string, Check<unknown> & { optional?: true }>)) {
    const field = Object.hasOwn(value, key) ? value[key] : undefined
    if (field === undefined && check.optional) continue
    out[key] = check(field)
  }
  return out as T
}

const list = <T>(check: Check<T>): Check<T[]> => (value) => {
  ensure(Array.isArray(value), 'list')
  return value.map(check)
}

const text = (max: number, pattern?: RegExp): Check<string> => (value) => {
  ensure(typeof value === 'string' && value.length <= max && (!pattern || pattern.test(value)), 'text')
  return value
}

const number = (min: number, max: number): Check<number> => (value) => {
  ensure(typeof value === 'number' && value >= min && value <= max, 'number')
  return value
}

const integer = <T extends number = number>(min: number, max: number): Check<T> => (value) => {
  ensure(Number.isInteger(value), 'integer')
  return number(min, max)(value) as T
}

const oneOf = <const T extends string | number | boolean>(...allowed: T[]): Check<T> => (value) => {
  ensure(allowed.includes(value as T), 'choice')
  return value as T
}

const bool: Check<boolean> = (value) => {
  ensure(typeof value === 'boolean', 'boolean')
  return value
}

const date: Check<string> = (value) => {
  ensure(isDate(value), 'date')
  return value
}

/** A week is named after its Monday. */
const monday: Check<string> = (value) => {
  const day = date(value)
  ensure(mondayOf(day) === day, 'Monday')
  return day
}

const time = text(5, /^([01]\d|2[0-3]):[0-5]\d$/)
/** One day ahead at most, for a phone with another clock. The next change must still get a later time. */
const instant: Check<number> = (value) => integer(0, now().getTime() + 86_400_000)(value)
const id = text(500, /^[^\u0000-\u001f]+$/)
const short = text(10_000)
const long = text(1_000_000)
const quantity = number(0, 1e12)

const topic = oneOf<Topic>('alcohol', 'smoking', 'fasting', 'food', 'workouts', 'prayer', 'money', 'phones', 'social')
const level = oneOf('light', 'standard', 'own')
const badgeKind = oneOf<BadgeKind>(
  'firstFullWeek', 'allSuits', 'steady', 'kept', 'comeback', 'firstOwn', 'weeks13', 'weeks26', 'weeks52',
)

const amount = object<Amount>({
  text: short,
  activeDays: integer<Amount['activeDays']>(1, 7),
  target: optional(quantity),
  unit: optional(short),
  asks: optional(oneOf('limit', 'time', 'prayer')),
})

const ownAmount = object<OwnAmount>({ text: short, target: optional(quantity), unit: optional(short) })

const record = { id, updatedAt: instant }

const yes = optional(oneOf(true))
const challengeId = text(500, /^(lib|own):/)
const cardSetup = {
  challengeId,
  level,
  ownAmount: optional(ownAmount),
  cue: optional(object<Cue>({ text: short, time: optional(time) })),
  detail: optional(short),
}

const checks: { [K in Exclude<TableName, 'settings'>]: Check<AppState[K][number]> } = {
  own: object<OwnChallenge>({
    ...record,
    id: text(500, /^own:[^\u0000-\u001f]+$/),
    source: oneOf('own'),
    suit: oneOf('body', 'without', 'mind', 'people'),
    name: short,
    title: short,
    standard: amount,
    light: amount,
    checkType: oneOf('tap', 'atLeast', 'atMost', 'timer', 'write', 'person'),
    topics: list(topic),
    safety: optional(oneOf('alcohol', 'smoking', 'fasting', 'workout')),
    food: bool,
    workout: bool,
    evening: bool,
    boonCover: bool,
    note: optional(short),
    morning: yes,
    thenDays: optional(integer<Amount['activeDays']>(1, 7)),
    eightWeeks: yes,
    removed: yes,
  }),
  // A planned card whose challenge is gone is left out by the engine, so these need no check of their references.
  plan: object<PlanWeek>({
    ...record,
    ...cardSetup,
    id: monday,
    chosen: yes,
    cleared: yes,
    moved: yes,
    unanswered: yes,
    joins: yes,
    skipped: optional(list(challengeId)),
    outcome: optional(oneOf('started', 'madeRoom')),
    gaveWay: optional(challengeId),
  }),
  saved: object<SavedCard>({ ...record, ...cardSetup }),
  runs: object<Run>({
    ...record,
    ...cardSetup,
    startedOn: monday,
    state: oneOf('active', 'finished', 'kept'),
    endedOn: optional(date),
    askHabitAt: integer(0, 1e6),
    asksFirst: yes,
    takesOver: optional(id),
  }),
  weeks: object<Week>({ ...record, id: monday, reviewedOn: date }),
  runWeeks: object<RunWeek>({
    ...record,
    weekId: monday,
    runId: id,
    amount,
    level,
    switchedToLight: optional(bool),
    result: optional(oneOf('full', 'covered', 'short', 'empty', 'paused')),
  }),
  checkIns: object<CheckIn>({
    ...record,
    runId: id,
    date,
    rest: yes,
    value: optional(quantity),
    text: optional(long),
    person: optional(short),
  }),
  boons: object<BoonEntry>({
    ...record,
    kind: oneOf('start', 'earned', 'cover', 'pause', 'swap', 'adjust'),
    amount: integer(-1000, 1000),
    date,
    runId: optional(id),
    pauseId: optional(id),
  }),
  pauses: object<Pause>({ ...record, kind: oneOf('holiday', 'health'), from: date, backOn: optional(date) }),
  badges: object<Badge>({ ...record, id: badgeKind, earnedOn: date }),
  keptChecks: object<KeptCheck>({ ...record, runId: id, date, stillDoing: bool }),
  clearances: object<Clearance>({ ...record, runId: id, pauseId: id }),
  people: object<Person>({ ...record, name: short, kind: oneOf('friend', 'relative', 'other'), phone: optional(short) }),
  outings: object<Outing>({ ...record, what: short, date, time: optional(time), withWhom: optional(short) }),
}

const settings = object<Settings>({
  id: oneOf('settings'),
  updatedAt: instant,
  adult: bool,
  startOn: optional(monday),
  planSeed: optional(integer(Number.MIN_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)),
  country: text(5, /^([A-Za-z]{2}|other)$/),
  hiddenTopics: list(topic),
  hiddenChallenges: list(id),
  eveningTime: time,
})

const tombstone = object<Synced>(record)

/** Returns a clean copy, or `undefined` if anything is wrong. */
export function parseState(data: unknown): AppState | undefined {
  try {
    ensure(isObject(data), 'data')
    const state = { settings: settings(data.settings) } as AppState
    ensure(!(data.settings as Synced).deleted, 'deleted settings')
    for (const name of TABLES) {
      if (name === 'settings') continue
      const rows = list((row): Synced => {
        ensure(isObject(row), 'record')
        if (row.deleted === undefined) return checks[name](row)
        ensure(row.deleted === true, 'deleted')
        return { ...tombstone(row), deleted: true }
      })(data[name])
      ensure(new Set(rows.map((row) => row.id)).size === rows.length, 'repeated id')
      ;(state[name] as Synced[]) = rows
    }
    checkReferences(state)
    return renewCards(state)
  } catch (error) {
    if (error instanceof Invalid) return undefined
    throw error
  }
}

/** A reference may point at a deleted record, but not at nothing. */
function checkReferences(state: AppState) {
  const ids = (rows: Synced[]) => new Set(rows.map((row) => row.id))
  const own = ids(state.own)
  const runs = ids(state.runs)
  const pauses = ids(state.pauses)
  const live = <T extends Synced>(rows: T[]) => rows.filter((row) => !row.deleted)

  for (const card of live(state.saved)) ensure(card.id === card.challengeId, 'saved card')
  for (const run of live(state.runs)) ensure(!run.challengeId.startsWith('own:') || own.has(run.challengeId), 'challenge')
  for (const row of live(state.runWeeks)) {
    ensure(runs.has(row.runId) && row.id === `${row.weekId}:${row.runId}`, 'run week')
  }
  for (const row of live(state.checkIns)) {
    ensure(runs.has(row.runId) && row.id === `${row.runId}:${row.date}`, 'check-in')
  }
  for (const row of live(state.keptChecks)) {
    ensure(runs.has(row.runId) && row.id === `${row.runId}:${mondayOf(row.date)}`, 'kept check')
  }
  for (const row of live(state.clearances)) {
    ensure(runs.has(row.runId) && pauses.has(row.pauseId) && row.id === `${row.runId}:${row.pauseId}`, 'clearance')
  }
  for (const row of live(state.boons)) {
    ensure((!row.runId || runs.has(row.runId)) && (!row.pauseId || pauses.has(row.pauseId)), 'boon')
  }
}
