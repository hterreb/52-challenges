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
  /** Active days a week from the second week on, without a question (D40). */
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
  /** Random cards are picked with it, so that every device picks the same ones. Set in set-up. */
  planSeed?: number
  /** ISO country code, or 'other' (D11). */
  country: string
  hiddenTopics: Topic[]
  hiddenChallenges: string[]
  /** When 'go without' challenges can be checked in. Default '20:00' (D58). */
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

/** A challenge with everything the person set for it. */
export interface CardSetup {
  challengeId: string
  level: Level
  /** Set when level is 'own'. */
  ownAmount?: OwnAmount
  cue?: Cue
  /** A limit, a time or a prayer (D40). Private: never in a reminder, a usage count or a notification. */
  detail?: string
}

/** One week of the year plan (D23). id is its Monday. */
export interface PlanWeek extends Synced, CardSetup {
  /** The person chose this card, so it comes back if it has to make room (D54). No view shows it (D23). */
  chosen?: true
  /** The safety check is passed for this start. Which check it was and what was answered is never stored (D24). */
  cleared?: true
  /** It had to make room before, and the app said so (D55). */
  moved?: true
  /** Its safety check had no answer for one week (D55). */
  unanswered?: true
  /** It starts beside the running cards, because the person added it (D26). */
  joins?: true
  /** Cards that were swapped away in this week, so that they do not come straight back. */
  skipped?: string[]
  /** Set once the week is decided. Before that, the card is still to come. */
  outcome?: 'started' | 'madeRoom'
  /** The card that had to make room in this week, for the one time the app says so. */
  gaveWay?: string
}

/** A planned card that had to make room (D25). id is the challenge. */
export interface SavedCard extends Synced, CardSetup {}

/** id is `run:${startedOn}:${challengeId}`, so that two devices make the same record. */
export interface Run extends Synced, CardSetup {
  /** A Monday. */
  startedOn: LocalDate
  /** What it is, or what it becomes on `endedOn`. */
  state: 'active' | 'finished' | 'kept'
  /** The day it left the stack. In the future while its last week goes on (D52). */
  endedOn?: LocalDate
  /** Good weeks at which the habit question is asked next. Starts at 10 (D6). */
  askHabitAt: number
  /** The person chose it in its own week, and its safety question has no answer yet (D23, D32). */
  asksFirst?: true
  /** The run it took over in its first week, for a boon (D62). The days of that run count for it. */
  takesOver?: string
}

/** A closed week: its review is answered (D48). id is its Monday. A week without a record is still open. */
export interface Week extends Synced {
  id: LocalDate
  reviewedOn: LocalDate
}

/**
 * 'full': seven check-ins. 'covered': a good week without a boon, because a boon or a pause filled a day (D28, D48).
 * 'empty': no check-in at all (D27). 'paused': a pause touched it and the goal was not reached (D28).
 */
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
  /**
   * 'adjust' is written by the sync merge only, to keep the balance from 0 to 4. 'start' is on phones that were set up
   * before D62.
   */
  kind: 'start' | 'earned' | 'cover' | 'pause' | 'swap' | 'adjust'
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
  plan: PlanWeek[]
  saved: SavedCard[]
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
 * on the server is gone. unreadable: the copy cannot be decrypted or is not valid. full: no room for a new copy.
 */
export type SyncProblem = 'off' | 'unreachable' | 'stale' | 'deleted' | 'unreadable' | 'tooLarge' | 'full'

/**
 * ended: Google no longer accepts the permission. full: no space in the person’s Drive. other: the file in Drive is not the
 * one that this phone wrote last, so it is not replaced without asking.
 */
export type DriveProblem = 'ended' | 'unreachable' | 'full' | 'other'

/** Stays on this device: never in a backup, never in sync. */
/** A key made from the person’s backup password, and the salt it was made with, both base64. The password is kept nowhere. */
export interface BackupLock {
  salt: string
  key: string
}

export interface DeviceSettings {
  theme: 'system' | 'light' | 'dark'
  /** Missing: the language of the phone (D79). */
  language?: 'en' | 'de'
  reminders: {
    on: boolean
    asked: boolean
    showNames: boolean
    /** The entry on the reminder server. `sent` is what was last sent, at `at`. */
    server?: { id: string; secret: string; sent: string; at: Instant }
    problem?: 'notSetUp' | 'unreachable'
  }
  usageConsent?: boolean
  /** “Send error reports” (D56). */
  errorReports?: boolean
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
  /** Locks the backup files of this phone (D84). */
  backupLock?: BackupLock
  /** The backup in the person’s own Google Drive (D87). */
  drive?: {
    consentAt: Instant
    /** While the person is at Google to sign in. */
    signIn?: { state: string; verifier: string }
    /** Google’s lasting permission (refresh token). Missing until the person has signed in. */
    permission?: string
    /** The file as this phone last wrote or loaded it. */
    file?: { id: string; revision: string }
    /** What was last saved, as a hash. */
    saved?: string
    lastSavedAt?: Instant
    problem?: DriveProblem
    /** With 'other': when that file was saved. */
    otherAt?: Instant
  }
}

/* ---------- Commands ---------- */

/** The plan as it was before a card was hidden. */
export type Restore = Pick<AppState, 'plan' | 'saved'>

export type Command =
  /** Plans all 52 weeks at once (D23). `seed` is for tests: without it, the time of set-up is the seed. */
  | { type: 'completeSetup'; hiddenTopics: Topic[]; country: string; seed?: number }
  /**
   * Chooses a card for a week to come, or for this week until its card has a check-in. `week` is its Monday. Without `level`, the card comes as it was
   * saved for later, or else as the standard version, and the other fields do not count. A safety check is asked in
   * the week before, or in this week before the first check-in, see `TodayView.askSafety`.
   */
  | ({ type: 'planCard'; week: LocalDate; level?: Level } & Omit<CardSetup, 'level'>)
  /**
   * Another random card for a week to come, or for this week until its card has a check-in. It counts as chosen, unless it has a safety check (D73, D74).
   * With `remove`, the person only took the old card out, so the new one is a recommendation (D89).
   */
  | { type: 'swapWeek'; week: LocalDate; remove?: true }
  /** The person confirms the recommended card of a week to come, so it counts as chosen (D74). */
  | { type: 'keepWeek'; week: LocalDate }
  /**
   * Another card takes the rest of this week from a running one, for a boon (D62). `level` as in 'planCard'. `cleared`:
   * the person passed its safety check just now.
   */
  | ({ type: 'swapCard'; runId: string; level?: Level; cleared?: boolean } & Omit<CardSetup, 'level'>)
  /** The card of the first week moves to the second and counts as chosen. The card there takes its old place. */
  | { type: 'exchangeWeeks'; weeks: [LocalDate, LocalDate] }
  /** A kept habit from `TodayView.bringBack` gets its card back next Monday (D34). */
  | { type: 'bringBack'; runId: string }
  | { type: 'hideChallenge'; challengeId: string }
  /** With `restore`, for “Undo” right after hiding: the coming weeks and the saved cards are as they were again. */
  | { type: 'unhideChallenge'; challengeId: string; restore?: Restore }
  | { type: 'saveOwn'; challenge: Omit<Challenge, 'id' | 'source'>; id?: string }
  | { type: 'deleteOwn'; id: string }
  | { type: 'checkIn'; runId: string; date: LocalDate; rest?: boolean; value?: number; text?: string; person?: string }
  | { type: 'undoCheckIn'; runId: string; date: LocalDate }
  | { type: 'coverDay'; runId: string; date: LocalDate }
  /** The missed days of this week stop counting, for one boon, and the week goes on from today (D67). */
  | { type: 'restartWeek'; runId: string }
  | { type: 'changeLevel'; runId: string; level: Level; ownAmount?: OwnAmount }
  | { type: 'changeCue'; runId: string; cue?: Cue }
  | { type: 'changeDetail'; runId: string; detail?: string }
  | { type: 'stopRun'; runId: string }
  /**
   * Closes the weeks of the review (D48). `weeks` is what the person saw, from `ReviewView.weeks`, so that a week
   * that ended in the meantime is not closed unseen. One decision for each item with `decide`.
   * `add` is the challenge the person adds, from `Engine.nextWeek` with the same decisions. Without it: “Not yet” (D26).
   */
  | { type: 'reviewWeek'; weeks: LocalDate[]; decisions: ReviewDecision[]; add?: string }
  | { type: 'keptCheck'; runId: string; stillDoing: boolean }
  /**
   * The answer to a question from `TodayView.askSafety`: for a planned card (D24), or again after a pause (D32).
   * Not suitable: the challenge is hidden, and a running card stops.
   */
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
  | 'notSetUp' | 'unknownChallenge' | 'unknownRun' | 'needsSafetyCheck' | 'alreadyRunning' | 'fastAndWorkout'
  | 'weekStarted' | 'noOtherCard' | 'oneFoodCard'
  | 'dayNotOpen' | 'tooEarlyInDay' | 'alreadyDone' | 'noRestDays'
  | 'noBoons' | 'coverLimit' | 'cannotCover' | 'restDaysLeft'
  | 'paused' | 'notPaused' | 'pauseTooLong' | 'invalidDates'
  | 'weekNotOver' | 'reviewChanged' | 'missingDecision' | 'habitScoreNeeded' | 'habitNotReady'
  | 'fastTooLong' | 'tooManyWorkoutDays' | 'needsDetail' | 'notAllowed' | 'invalidInput'

export type ReduceResult = { ok: true; changes: Change[] } | { ok: false; reason: Refusal }

/* ---------- View models ---------- */

/** A card of the plan that has not started. */
export interface PlannedCard {
  /** The Monday it is planned for. */
  week: LocalDate
  challenge: Challenge
  level: Level
  amount: Amount
  cue?: Cue
  /** If `amount.asks` is set and this is missing, the app asks before the first check-in (D40). */
  detail?: string
  /** It has a safety check without an answer. It is asked from the Monday before on, in `TodayView.askSafety`. */
  needsCheck: boolean
  /** A pause covers its whole week, so it will have to make room (D28). */
  paused: boolean
  /** False in its own week: then another card can take its place, but it cannot move (D23). */
  canChange: boolean
  /** The person chose it. Every other card is a recommendation (D63). */
  chosen: boolean
}

/** A planned card that has to make room, and where it goes: to the Monday of a later week, or to “saved for later”. */
export interface MakesRoom {
  challenge: Challenge
  to: LocalDate | 'saved'
}

/** What the next open Monday brings, and why. */
export interface NextWeek {
  /** The Monday. This week’s own while its card still waits for the answer to the review. */
  week: LocalDate
  /**
   * starts: no other card runs. joins: the person added it. offer: a slot is open, so the review asks “Add” or
   * “Not yet” (D26). makesRoom: another card goes on. paused: a pause covers the whole week. nothing: no card is left.
   */
  what: 'starts' | 'joins' | 'offer' | 'makesRoom' | 'paused' | 'nothing'
  /** The card that starts, joins or is offered. */
  card?: PlannedCard
  /** The planned card that cannot start. With an offer: what happens to it after “Not yet”, or if it is not `card`. */
  makesRoom?: MakesRoom
  /** The app has said before that this card moves on, so it does not say it again (D55). */
  toldBefore?: true
}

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
  /** The app proposes to rest today (D60). */
  restProposed: boolean
  canUndo: boolean
  /** Its first week, and nothing is checked in yet: `swapWeek` brings another card (D23). */
  canSwap: boolean
  /** `swapCard` can swap it now, and there is a boon to pay for it (D62). */
  canSwapForBoon: boolean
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

/** A safety check that is open: before a planned card starts (D24), or again after a pause (D32). */
export interface SafetyAsk {
  /** For a planned card, the ID its run will have. */
  runId: string
  challenge: Challenge
  /** Set for a planned card: the Monday it starts, if it is cleared. This Monday if it was chosen in its own week. */
  startsOn?: LocalDate
  /** The checks to show, one after the other. An own amount can bring one of its own (D8). */
  kinds: SafetyKind[]
  /** The card waits for the answer. Not if the check only advises and the person chose the card (D24, D73). */
  waits: boolean
}

export interface TodayView {
  /**
   * setup: not set up yet. choose: no card runs and none is left to plan. waiting: the next card starts on a later Monday.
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
  /** The first Monday a card can be chosen for. */
  newCardStartsOn: LocalDate
  /** What the next Monday brings if every running card goes on. `Engine.nextWeek` answers it for other decisions. */
  next?: NextWeek
  /** The planned card that had to make room this week. Not set again when the same card moves on (D55). `told`: the review said it. */
  madeRoom?: MakesRoom & { told?: true }
  /** Good weeks still needed on the newest card before another can join. */
  goodWeeksToAdd?: number
  /** Kept habits whose weekly check is due, with or without a running week (D21). */
  keptDue: { runId: string; title: string }[]
  /** Open safety questions: running cards first, then planned ones. */
  askSafety: SafetyAsk[]
  /** Kept habits with two “no” answers in a row, offered back while next week has a free slot. See `bringBack` (D34). */
  bringBack: { runId: string; challengeId: string; title: string }[]
  /** The first seven days after a pause suggest the light version. */
  suggestLightAfterPause: boolean
}

export interface YearCell {
  /** The Monday. */
  week: LocalDate
  /** 'before': the person had not started yet. 'review': over, with check-ins, and not answered yet. 'open': still to come. */
  state: WeekResult | 'before' | 'review' | 'now' | 'open'
  /** That week's newest card, or else the planned one. */
  challenge?: Pick<Challenge, 'id' | 'suit' | 'title'>
  /** A good week in the light version. */
  light?: boolean
  /** Still to come, and the person chose the card (D63). */
  chosen?: boolean
  /** The suits of the other cards that ran, newest first (D70). */
  others?: Suit[]
  /** Cards that are a habit now, and had their last good week here (D70). */
  kept?: Pick<Challenge, 'id' | 'suit' | 'title'>[]
}

/** What happened in one week of the year. */
export interface YearDetail {
  /** The Monday. */
  from: LocalDate
  /** A pause touched the week. */
  pause?: Pause['kind']
  /** The cards of that week, newest first. `result` is set once the week is closed. */
  cards: {
    runId: string
    challenge: Pick<Challenge, 'id' | 'suit' | 'title'>
    amount: string
    count: number
    needed: number
    result?: WeekResult
    /** The seven days of that week. */
    pips: Pip[]
  }[]
}

export interface YearView {
  /** One for each week of the calendar year, 52 or 53 (D63). */
  cells: YearCell[]
  /** One for each week up to the current one, at the same index as in `cells`. */
  details: YearDetail[]
  /** The cards to come in the shown year, oldest first (D23). */
  coming: PlannedCard[]
  /** “Saved for later”. Hidden cards are left out. */
  saved: { challenge: Challenge; level: Level; amount: Amount; cue?: Cue; detail?: string }[]
  /** The number of the running week, if it is in this year. */
  position?: number
  /** Weeks of this year that are still to come. */
  weeksLeft: number
  /** The calendar year. A week belongs to the year of its Thursday. */
  year: number
  /** The years there are to look at, up to the next one. */
  years: number[]
  challenges: { runId: string; challenge: Challenge; corner: number | 'K'; stage: Stage; goodWeeks: number; state: Run['state'] }[]
  badges: Badge[]
}

export interface BoonsView {
  balance: number
  max: number
  coverable: { runId: string; title: string; date: LocalDate }[]
  /** The running cards that a boon can swap now (D62), also without a boon to pay for it. */
  swappable: { runId: string; title: string }[]
  /** The running cards whose week can start again today (D67), also without a boon to pay for it. */
  restartable: { runId: string; title: string }[]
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
  /** The state with what time has done to the plan since the last command. The next command writes the same records. */
  catchUp(state: AppState, now: Date): AppState
  /** What the next Monday brings if the open review is answered like this. A card without a decision goes on. */
  nextWeek(state: AppState, now: Date, decisions?: ReviewDecision[]): NextWeek | undefined
  /** The planned cards that a pause would keep from starting, to show before it is saved (D28). */
  pausedCards(state: AppState, now: Date, from: LocalDate, backOn?: LocalDate): PlannedCard[]
  /** Why a challenge cannot be planned, or undefined if it can. */
  blocked(state: AppState, challengeId: string, now: Date): Refusal | undefined
  /** The safety checks that come before this card (D8, D24). */
  safetyKinds(state: AppState, card: CardSetup, now: Date): SafetyKind[]
  /** Library and own challenges, hidden ones included. */
  allChallenges(state: AppState): Challenge[]
}
