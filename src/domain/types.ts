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

/** What a card still has to be told before it can be checked in (D40). */
export type DetailKind = 'limit' | 'time' | 'prayer'

export interface Amount {
  /** As shown on the card, such as '20 minutes'. */
  text: string
  /** Active days in a week (D9). The other days are days off, or rest days on a workout card (D50). */
  activeDays: DayCount
  /** Goal for 'atLeast' and 'atMost', minutes for 'timer'. */
  target?: number
  unit?: string
  /** The card needs this detail from the person, in `Run.detail`. */
  asks?: DetailKind
}

/** “Your own number” changes the amount only, never the days a week (D30). */
export type OwnAmount = Omit<Amount, 'activeDays' | 'asks'>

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
  /** Counts for the day the person wakes up: the evening rule skips it (D38). */
  morning?: true
  /** Active days a week after the first good week, without a question (D40). */
  thenDays?: DayCount
  /** The review says once that benefits showed at eight weeks. */
  eightWeeks?: true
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
  /** The first Monday (D22). */
  startOn?: LocalDate
  /** ISO country code, or 'other' (D11). */
  country: string
  hiddenTopics: Topic[]
  hiddenChallenges: string[]
  /** When 'go without' challenges can be checked in. Default '18:00'. */
  eveningTime: LocalTime
}

/** `removed`: deleted by the person, but past weeks still need its name and suit. */
export type OwnChallenge = Challenge & Synced & { removed?: true }

export interface Cue {
  /** 'After lunch' */
  text: string
  /** Time of the reminder. */
  time?: LocalTime
}

/** id is `run:${startedOn}:${challengeId}`, so that two devices make the same record. */
export interface Run extends Synced {
  challengeId: string
  level: Level
  /** Set when level is 'own'. */
  ownAmount?: OwnAmount
  cue?: Cue
  /** A limit, a time or a prayer (D40). Private: never in a reminder, a usage count or a notification. */
  detail?: string
  /** A Monday. */
  startedOn: LocalDate
  /** What it is, or what it becomes on `endedOn`. */
  state: 'active' | 'finished' | 'kept'
  /** The day it left the stack. In the future while its last week goes on (D52). */
  endedOn?: LocalDate
  /** Good weeks at which the habit question is asked next. Starts at 10 (D6). */
  askHabitAt: number
}

/** A closed week: its review is answered (D48). id is its Monday. A week without a record is still open. */
export interface Week extends Synced {
  id: LocalDate
  reviewedOn: LocalDate
}

/** 'empty': no check-in at all (D27). 'paused': a pause touched it and the goal was not reached (D28). */
export type WeekResult = 'full' | 'covered' | 'short' | 'empty' | 'paused'

/**
 * One challenge in one week. id is `${weekId}:${runId}`.
 * A missing record means that the card carried on with the amount of its run.
 */
export interface RunWeek extends Synced {
  /** The Monday. */
  weekId: LocalDate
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
  date: LocalDate
  /** A day off, or a rest day on a workout card (D50). */
  rest?: true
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
  /** For 'cover': the run whose day (`date`) is covered. */
  runId?: string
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
 * The quick weekly check on a kept habit. id is `${runId}:${Monday of the week it was answered in}` (D21).
 * A "no" lets a fast and a workout run together again (D20).
 */
export interface KeptCheck extends Synced {
  runId: string
  date: LocalDate
  stillDoing: boolean
}

/**
 * A running card was asked its safety check again after a pause and may go on (D32). id is `${runId}:${pauseId}`.
 * Which check it was and what was answered is never stored.
 */
export interface Clearance extends Synced {
  runId: string
  pauseId: string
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
  clearances: Clearance[]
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
  | { type: 'completeSetup'; hiddenTopics: Topic[]; country: string }
  /** `safetyPassed` must be true for a challenge with a safety check. The answer itself is never stored. */
  | { type: 'takeCard'; challengeId: string; level: Level; ownAmount?: OwnAmount; cue?: Cue; detail?: string; safetyPassed?: boolean }
  | { type: 'hideChallenge'; challengeId: string }
  | { type: 'unhideChallenge'; challengeId: string }
  | { type: 'saveOwn'; challenge: Omit<Challenge, 'id' | 'source'>; id?: string }
  | { type: 'deleteOwn'; id: string }
  | { type: 'checkIn'; runId: string; date: LocalDate; rest?: boolean; value?: number; text?: string; person?: string }
  | { type: 'undoCheckIn'; runId: string; date: LocalDate }
  | { type: 'coverDay'; runId: string; date: LocalDate }
  | { type: 'changeLevel'; runId: string; level: Level; ownAmount?: OwnAmount }
  | { type: 'changeCue'; runId: string; cue?: Cue }
  | { type: 'changeDetail'; runId: string; detail?: string }
  | { type: 'stopRun'; runId: string }
  /**
   * Closes the weeks of the review (D48). `weeks` is what the person saw, from `ReviewView.weeks`, so that a week
   * that ended in the meantime is not closed unseen. One decision for each item with `decide`.
   */
  | { type: 'reviewWeek'; weeks: LocalDate[]; decisions: ReviewDecision[] }
  | { type: 'keptCheck'; runId: string; stillDoing: boolean }
  /** The safety check asked again after a pause (D32). Not suitable: the card stops and its challenge is hidden. */
  | { type: 'answerSafety'; runId: string; suitable: boolean }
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
  /** Change of amount, from the first week without a check-in on (D52). */
  level?: Level
  ownAmount?: OwnAmount
  /** Answer to “I do this without having to remember”, 1 to 5. Needed when the review asks for it. */
  habitScore?: 1 | 2 | 3 | 4 | 5
}

export type Refusal =
  | 'notSetUp' | 'unknownChallenge' | 'unknownRun' | 'needsSafetyCheck' | 'alreadyRunning'
  | 'stackFull' | 'newestNotSteady' | 'oneFoodAtATime' | 'fastAndWorkout'
  | 'dayNotOpen' | 'tooEarlyInDay' | 'alreadyDone' | 'noRestDays'
  | 'noBoons' | 'coverLimit' | 'cannotCover' | 'restDaysLeft'
  | 'paused' | 'notPaused' | 'pauseTooLong' | 'invalidDates'
  | 'weekNotOver' | 'reviewChanged' | 'missingDecision' | 'habitScoreNeeded' | 'habitNotReady'
  | 'fastTooLong' | 'tooManyWorkoutDays' | 'needsDetail' | 'notAllowed' | 'invalidInput'

export type ReduceResult = { ok: true; changes: Change[] } | { ok: false; reason: Refusal }

/* ---------- View models ---------- */

/** 'missed': a past day that nothing fills yet. It can still be filled while its week is open (D47). */
export type Pip = 'done' | 'rest' | 'covered' | 'paused' | 'missed' | 'today' | 'open'
export type DayAction = 'checkIn' | 'rest' | 'cover' | 'undo'
export type Stage = 'new' | 'tried' | 'steady' | 'kept'

export interface CardView {
  runId: string
  challenge: Challenge
  level: Level
  amount: Amount
  cue?: Cue
  detail?: string
  /** D5 */
  corner: number | 'K'
  goodWeeks: number
  stage: Stage
  /** Always seven, Monday to Sunday (D50). */
  pips: Pip[]
  /** Active days done or covered, never above `needed`. */
  count: number
  /** Active days the week needs. */
  needed: DayCount
  /** Rest days that can still be taken this week. A paused day uses one up. */
  restLeft: number
  /** Checked in today, a rest day included. */
  doneToday: boolean
  /** Today's check-in, if there is one. */
  todayCheckIn?: CheckIn
  canCheckIn: boolean
  /** Today can be a rest day, at any time of the day. */
  canRest: boolean
  /** Today's check-in can be taken back. */
  canUndo: boolean
  /** False while a card waits for the next week. */
  joined: boolean
  /** This is its last week: what it becomes on the next Monday (D52). */
  leaving?: 'finished' | 'kept'
  /** The level and amount from the next week on. */
  nextLevel: Level
  nextAmount: Amount
  /** Switching to light now changes this week, which then earns no boon (D4). */
  lightNow: boolean
  /** That switch costs this week's boon (D33). False after a pause while nothing is checked in yet (D52). */
  lightCostsBoon: boolean
  /** Days after a pause cannot be checked in until the safety question is answered (D32). */
  waitsForSafety: boolean
  /** Check-ins of this run that hold words or a name, newest first. */
  journal: { date: LocalDate; text?: string; person?: string }[]
  /** Set when the check-in opens later today. */
  opensAt?: LocalTime
  /** The past days of every open week, in date order, with what can be done for each now (D47). */
  pastDays: { date: LocalDate; can: DayAction[] }[]
  /** Days 1 to 3 of every alcohol week show the warning again (D19). */
  showSafetyReminder: boolean
  /** One sentence for screen readers. */
  label: string
}

export interface ReviewWeek {
  /** The Monday. */
  weekId: LocalDate
  result: WeekResult
  count: number
  needed: DayCount
  earnsBoon: boolean
  /** Full week, but four boons are already held. */
  boonsFull: boolean
  /** The seven days of this week. */
  pips: Pip[]
}

/** One card with all its weeks that are over. */
export interface ReviewItem {
  /** As it stands in the latest of these weeks. `pastDays` holds the days of these weeks only. */
  card: CardView
  /** Oldest first, never empty. */
  weeks: ReviewWeek[]
  /** False for a card that was stopped or already has its answer: it only shows its result. */
  decide: boolean
  /** Good weeks after the review is answered. */
  goodWeeksAfter: number
  /** The review makes it steady, so a slot opens. */
  becomesSteady: boolean
  askHabit: boolean
  suggestLight: boolean
  /** This review completes four good smoke-free weeks in a row, the 28 days. Said once (D31). */
  smokeFree: boolean
  /** Meditation, at its second good week: say once that benefits showed at eight weeks. */
  suggestEightWeeks: boolean
}

export interface ReviewView {
  /** The Mondays of the weeks it covers, oldest first. The answer sends them back. */
  weeks: LocalDate[]
  items: ReviewItem[]
  newBadges: BadgeKind[]
}

export interface PauseView {
  pause: Pause
  /** Days since it began, today included. */
  day: number
}

/** A safety check that has to be answered again (D32). */
export interface SafetyAsk {
  runId: string
  challenge: Challenge
  /** The checks to show, one after the other. An own amount can bring one of its own (D8). */
  kinds: SafetyKind[]
}

export interface TodayView {
  /**
   * setup: not set up yet. choose: no card. waiting: the cards start on a later Monday.
   * running and paused speak for themselves. A review never hides any of these: see `review`.
   */
  mode: 'setup' | 'choose' | 'waiting' | 'running' | 'paused'
  date: LocalDate
  /** The calendar week, counted from the first Monday. 0 before it. */
  weekIndex: number
  /** 1 for Monday to 7 for Sunday. */
  dayOfWeek: number
  /** While waiting: the Monday the cards start. */
  startsOn?: LocalDate
  /** Newest first. */
  cards: CardView[]
  boons: number
  pause?: PauseView
  /** Set while a week that is over waits for its answer. The current week goes on beside it. */
  review?: ReviewView
  /** The Monday a card taken now would start. */
  newCardStartsOn: LocalDate
  /** A slot is open on that Monday. */
  canAddCard: boolean
  /** Good weeks still needed on the newest card before another can join. */
  goodWeeksToAdd?: number
  /** Kept habits whose weekly check is due, with or without a running week (D21). */
  keptDue: { runId: string; title: string }[]
  /** Open safety questions, newest card first. */
  askSafety: SafetyAsk[]
  /** Kept habits with two “no” answers in a row, offered back while a slot is free. Take the card to bring it back (D34). */
  bringBack: { runId: string; challengeId: string; title: string }[]
  /** The first seven days after a pause suggest the light version. */
  suggestLightAfterPause: boolean
}

export interface YearCell {
  /** 'review': over, with check-ins, and not answered yet. 'open': still to come. */
  state: WeekResult | 'review' | 'now' | 'open'
  /** Suit of that week's newest card. */
  suit?: Suit
}

/** What happened in one week of the year. */
export interface YearDetail {
  /** The Monday. */
  from: LocalDate
  /** A pause touched the week. */
  pause?: Pause['kind']
  /** The cards of that week, newest first. `result` is set once the week is closed. */
  cards: { runId: string; title: string; suit: Suit; amount: string; count: number; needed: number; result?: WeekResult }[]
}

export interface YearView {
  /** Always 52. */
  cells: YearCell[]
  /** One for each week up to the current one, at the same index as in `cells`. */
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
