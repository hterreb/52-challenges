/**
 * Shared contract of the app: records, commands and view models.
 * The engine, the store and the screens are built against this file.
 * D-numbers refer to docs/decisions.md.
 */

/** Local calendar day, 'YYYY-MM-DD'. */
export type LocalDate = string
/** Local time, 'HH:MM'. */
export type LocalTime = string
/** Milliseconds since 1970. */
export type Instant = number

export type DayCount = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type Suit = 'body' | 'without' | 'mind' | 'people'

/** What a person can leave out in set-up. One challenge can have several. */
export type Topic =
  | 'alcohol' | 'smoking' | 'fasting' | 'food' | 'workouts'
  | 'prayer' | 'money' | 'phones' | 'social'

export type CheckType = 'tap' | 'atLeast' | 'atMost' | 'timer' | 'write' | 'person'
export type SafetyKind = 'alcohol' | 'smoking' | 'fasting' | 'workout'
export type Level = 'light' | 'standard' | 'own'

export interface Amount {
  /** As shown on the card, such as '20 minutes'. */
  text: string
  /** Days needed in a week (D9). */
  days: DayCount
  /** Goal for 'atLeast' and 'atMost', minutes for 'timer'. */
  target?: number
  unit?: string
}

export interface Challenge {
  /** 'lib:walk' or 'own:<uuid>'. */
  id: string
  source: 'library' | 'own'
  suit: Suit
  /** Name in lists, such as 'Alcohol'. */
  name: string
  /** Title on the card. It must make sense alone, such as 'No alcohol'. */
  title: string
  standard: Amount
  light: Amount
  checkType: CheckType
  topics: Topic[]
  safety?: SafetyKind
  /** Marked Food in the library: only one runs at a time (D17). */
  food: boolean
  /** Never runs next to the overnight fast. */
  workout: boolean
  /** Can only be checked in from the evening time on. */
  evening: boolean
  /** False for smoke-free: boons cannot cover a day (D7). */
  boonCover: boolean
  note?: string
}

/* ---------- Records ---------- */

export interface Synced {
  id: string
  updatedAt: Instant
  deleted?: true
}

export interface Settings extends Synced {
  id: 'settings'
  /** Confirmed 18 or over. */
  adult: boolean
  /** The first day of the first week. */
  startOn?: LocalDate
  /** ISO country code, or 'other' (D11). */
  country: string
  hiddenTopics: Topic[]
  hiddenChallenges: string[]
  /** When 'go without' challenges can be checked in. Default '18:00'. */
  eveningTime: LocalTime
}

export type OwnChallenge = Challenge & Synced

export interface Cue {
  /** 'After lunch' */
  text: string
  /** Time of the reminder. */
  time?: LocalTime
}

export interface Run extends Synced {
  challengeId: string
  level: Level
  /** Set when level is 'own'. */
  ownAmount?: Amount
  cue?: Cue
  startedOn: LocalDate
  state: 'active' | 'finished' | 'kept'
  endedOn?: LocalDate
  /** Good weeks at which the habit question is asked next. Starts at 10 (D6). */
  askHabitAt: number
}

/** The shared week (D1). */
export interface Week extends Synced {
  /** 1, 2, 3 ... Only weeks count here, not pauses. */
  index: number
  startedOn: LocalDate
  /** Set when the review is answered. */
  reviewedOn?: LocalDate
}

export type WeekResult = 'full' | 'covered' | 'short'

/** One challenge in one week. id is `${weekId}:${runId}`. */
export interface RunWeek extends Synced {
  weekId: string
  runId: string
  amount: Amount
  level: Level
  /** Switched to light during this week: no boon (D4). */
  switchedToLight?: boolean
  /** Set by the review. */
  result?: WeekResult
}

/** id is `${runId}:${date}`. */
export interface CheckIn extends Synced {
  runId: string
  weekId: string
  date: LocalDate
  /** Number reached, or minutes on the timer. */
  value?: number
  /** Journal text. Never leaves the device unencrypted. */
  text?: string
  /** Who was contacted. */
  person?: string
}

/** The balance is the sum of `amount`. IDs come from the cause, such as `earned:${runWeekId}`. */
export interface BoonEntry extends Synced {
  /** 'adjust' is written by the sync merge only, to keep the balance from 0 to 4. */
  kind: 'start' | 'earned' | 'cover' | 'pause' | 'adjust'
  amount: number
  date: LocalDate
  /** For 'cover': the run, its week and the day covered (`date`). */
  runId?: string
  weekId?: string
  pauseId?: string
}

export interface Pause extends Synced {
  kind: 'holiday' | 'health'
  from: LocalDate
  /** First day back. Missing for an open health pause. */
  backOn?: LocalDate
}

export type BadgeKind =
  | 'firstFullWeek' | 'allSuits' | 'steady' | 'kept' | 'comeback'
  | 'firstOwn' | 'weeks13' | 'weeks26' | 'weeks52'

/** id is the badge kind. */
export interface Badge extends Synced {
  id: BadgeKind
  earnedOn: LocalDate
}

/**
 * The quick weekly check on a kept habit. id is `${runId}:${weekId}`, with the latest week at the time (D21).
 * A "no" lets a fast and a workout run together again (D20).
 */
export interface KeptCheck extends Synced {
  runId: string
  weekId: string
  date: LocalDate
  stillDoing: boolean
}

export interface Person extends Synced {
  name: string
  kind: 'friend' | 'relative' | 'other'
  phone?: string
}

export interface Outing extends Synced {
  what: string
  date: LocalDate
  time?: LocalTime
  withWhom?: string
}

export interface AppState {
  settings: Settings
  own: OwnChallenge[]
  runs: Run[]
  weeks: Week[]
  runWeeks: RunWeek[]
  checkIns: CheckIn[]
  boons: BoonEntry[]
  pauses: Pause[]
  badges: Badge[]
  keptChecks: KeptCheck[]
  people: Person[]
  outings: Outing[]
}

/** Table names in Dexie, in backups and in sync. */
export type TableName = keyof AppState

export interface Change {
  table: TableName
  /** The full record to write. A delete is a record with `deleted: true`. */
  record: Synced
}

/**
 * off: the server has sync switched off. stale: the server sent an older copy. deleted: the copy
 * on the server is gone. unreadable: the copy cannot be decrypted or is not valid.
 */
export type SyncProblem = 'off' | 'unreachable' | 'stale' | 'deleted' | 'unreadable' | 'tooLarge'

/** Stays on this device: never in a backup, never in sync. */
export interface DeviceSettings {
  theme: 'system' | 'light' | 'dark'
  reminders: {
    on: boolean
    asked: boolean
    showNames: boolean
    /** The entry on the reminder server. `sent` is what was last sent, at `at`. */
    server?: { id: string; secret: string; sent: string; at: Instant }
    problem?: 'notSetUp' | 'unreachable'
  }
  usageConsent?: boolean
  /** Counts not yet sent, and the once-only counters this phone has counted (D13). */
  usage?: { queue: Record<string, number>; once: string[] }
  sync?: {
    consentAt: Instant
    code: string
    lastSyncAt?: Instant
    /** Newest server version seen. An older one is refused. */
    version?: number
    /** Hash of the data last synced. */
    synced?: string
    /** There are changes that still have to be sent. */
    pending?: boolean
    problem?: SyncProblem
  }
  installSkipped?: boolean
  lastBackupAt?: Instant
}

/* ---------- Commands ---------- */

export type Command =
  | { type: 'completeSetup'; hiddenTopics: Topic[]; startOn: LocalDate; country: string }
  /** `safetyPassed` must be true for a challenge with a safety check. The answer itself is never stored. */
  | { type: 'takeCard'; challengeId: string; level: Level; ownAmount?: Amount; cue?: Cue; safetyPassed?: boolean }
  | { type: 'hideChallenge'; challengeId: string }
  | { type: 'unhideChallenge'; challengeId: string }
  | { type: 'saveOwn'; challenge: Omit<Challenge, 'id' | 'source'>; id?: string }
  | { type: 'deleteOwn'; id: string }
  | { type: 'checkIn'; runId: string; date: LocalDate; value?: number; text?: string; person?: string }
  | { type: 'undoCheckIn'; runId: string; date: LocalDate }
  | { type: 'coverDay'; runId: string; date: LocalDate }
  | { type: 'changeLevel'; runId: string; level: Level; ownAmount?: Amount }
  | { type: 'changeCue'; runId: string; cue?: Cue }
  | { type: 'stopRun'; runId: string }
  /** Closes the week. Needs one decision for each active run. */
  | { type: 'reviewWeek'; decisions: ReviewDecision[] }
  | { type: 'keptCheck'; runId: string; stillDoing: boolean }
  | { type: 'startPause'; kind: 'holiday' | 'health'; from: LocalDate; backOn?: LocalDate }
  | { type: 'endPause' }
  | { type: 'updateSettings'; patch: Partial<Pick<Settings, 'country' | 'hiddenTopics' | 'eveningTime'>> }
  | { type: 'savePerson'; person: Omit<Person, keyof Synced>; id?: string }
  | { type: 'deletePerson'; id: string }
  | { type: 'saveOuting'; outing: Omit<Outing, keyof Synced>; id?: string }
  | { type: 'deleteOuting'; id: string }

export interface ReviewDecision {
  runId: string
  next: 'keepGoing' | 'finish' | 'keep'
  /** Change of amount from the next week on. */
  level?: Level
  ownAmount?: Amount
  /** Answer to “I do this without having to remember”, 1 to 5. Needed when the review asks for it. */
  habitScore?: 1 | 2 | 3 | 4 | 5
}

export type Refusal =
  | 'notSetUp' | 'unknownChallenge' | 'unknownRun' | 'needsSafetyCheck' | 'alreadyRunning'
  | 'stackFull' | 'newestNotSteady' | 'oneFoodAtATime' | 'fastAndWorkout'
  | 'dayNotOpen' | 'tooEarlyInDay' | 'tooLateForYesterday' | 'alreadyDone'
  | 'noBoons' | 'coverLimit' | 'cannotCover' | 'nothingMissed'
  | 'paused' | 'notPaused' | 'pauseTooLong' | 'invalidDates'
  | 'weekNotOver' | 'reviewFirst' | 'missingDecision' | 'habitScoreNeeded' | 'habitNotReady'
  | 'fastTooLong' | 'notAllowed' | 'invalidInput'

export type ReduceResult = { ok: true; changes: Change[] } | { ok: false; reason: Refusal }

/* ---------- View models ---------- */

export type Pip = 'done' | 'covered' | 'missed' | 'today' | 'open'
export type Stage = 'new' | 'tried' | 'steady' | 'kept'

export interface CardView {
  runId: string
  challenge: Challenge
  level: Level
  amount: Amount
  cue?: Cue
  /** D5 */
  corner: number | 'K'
  goodWeeks: number
  stage: Stage
  /** One for each day needed, in the order they fill in. */
  pips: Pip[]
  /** Done and covered days. */
  count: number
  needed: DayCount
  doneToday: boolean
  /** Today's check-in, if there is one. */
  todayCheckIn?: CheckIn
  canCheckIn: boolean
  /** False while a card waits for the next week. */
  joined: boolean
  /** The level and amount from the next week on. */
  nextLevel: Level
  nextAmount: Amount
  /** Switching to light now changes this week, which then earns no boon (D4). */
  lightNow: boolean
  /** Check-ins of this run that hold words or a name, newest first. */
  journal: { date: LocalDate; text?: string; person?: string }[]
  /** Set when the check-in opens later today. */
  opensAt?: LocalTime
  /** Set while yesterday is missed and can still be acted on (D10). */
  yesterday?: { date: LocalDate; canCheckIn: boolean; canCover: boolean }
  /** Missed days that a boon can cover now. */
  coverable: LocalDate[]
  /** Days 1 to 3 of every alcohol week show the warning again (D19). */
  showSafetyReminder: boolean
  /** One sentence for screen readers. */
  label: string
}

export interface ReviewItem {
  card: CardView
  result: WeekResult
  earnsBoon: boolean
  /** Full week, but four boons are already held. */
  boonsFull: boolean
  /** Good weeks after this week is closed. */
  goodWeeksAfter: number
  /** This week makes it steady, so a slot opens. */
  becomesSteady: boolean
  askHabit: boolean
  suggestLight: boolean
  /** Gratitude journal after a good week: the same text once a week, offered as an 'own' amount. */
  weeklyOption?: Amount
  /** Meditation, at its second good week: say once that benefits showed at eight weeks. */
  suggestEightWeeks: boolean
}

export interface ReviewView {
  weekIndex: number
  items: ReviewItem[]
  newBadges: BadgeKind[]
}

export interface PauseView {
  pause: Pause
  /** Days since it began, today included. */
  day: number
}

export interface TodayView {
  /**
   * setup: not set up yet. choose: no running challenge. waiting: the first week starts later.
   * running, paused and review speak for themselves.
   */
  mode: 'setup' | 'choose' | 'waiting' | 'running' | 'paused' | 'review'
  date: LocalDate
  weekIndex: number
  /** 1 to 7 while a week runs. */
  dayOfWeek?: number
  startsOn?: LocalDate
  /** Newest first. */
  cards: CardView[]
  boons: number
  pause?: PauseView
  review?: ReviewView
  /** The day a card taken now would start. While a pause is open, only a rough guess. */
  newCardStartsOn?: LocalDate
  /** A slot is open. A card taken now joins when the next week starts, or today if none runs. */
  canAddCard: boolean
  /** Good weeks still needed on the newest card before another can join. */
  goodWeeksToAdd?: number
  /** Kept habits whose weekly check is due, with or without a running week (D21). */
  keptDue: { runId: string; title: string }[]
  /** The first week after a pause suggests the light version. */
  suggestLightAfterPause: boolean
}

export interface YearCell {
  state: 'full' | 'covered' | 'short' | 'paused' | 'now' | 'open'
  /** Suit of that week's newest card. */
  suit?: Suit
}

/** What happened in one filled cell of the year. */
export interface YearDetail {
  /** First day of the week, or of the seven paused days. */
  from: LocalDate
  pause?: Pause['kind']
  /** The cards of that week, newest first. Empty for a pause. */
  cards: { runId: string; title: string; suit: Suit; amount: string; count: number; needed: number; result?: WeekResult }[]
}

export interface YearView {
  /** Always 52. */
  cells: YearCell[]
  /** One for each filled cell, at the same index as in `cells`. */
  details: YearDetail[]
  /** Position in the year, 1 to 52. */
  position: number
  /** Which year this is, from 1. */
  year: number
  challenges: { runId: string; challenge: Challenge; corner: number | 'K'; stage: Stage; goodWeeks: number; state: Run['state'] }[]
  badges: Badge[]
}

export interface BoonsView {
  balance: number
  max: number
  coverable: { runId: string; title: string; date: LocalDate }[]
  /** The pause that 'endPause' would end: the one that is on, or else the next one planned. */
  pause?: Pause
  /** Longest holiday the balance pays for, in days: 0, 7 or 14. */
  longestHoliday: number
}

export interface Engine {
  initialState(now: Date): AppState
  reduce(state: AppState, command: Command, now: Date): ReduceResult
  /** Applies changes to a state in memory. Used by the store and by tests. */
  apply(state: AppState, changes: Change[]): AppState
  todayView(state: AppState, now: Date): TodayView
  yearView(state: AppState, now: Date, year?: number): YearView
  boonsView(state: AppState, now: Date): BoonsView
  /** The next card to offer, or undefined if everything is hidden or in use. `skip` holds the cards swapped away. */
  suggest(state: AppState, now: Date, skip?: string[]): Challenge | undefined
  /** Why a challenge cannot be taken now, or undefined if it can. */
  blocked(state: AppState, challengeId: string, now: Date): Refusal | undefined
  /** Library and own challenges, hidden ones included. */
  allChallenges(state: AppState): Challenge[]
}
