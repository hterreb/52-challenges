/* Test data only. */
import type { AppState, Change, Challenge, Command, Engine, ReduceResult } from '../domain/types'

export const emptyState = (): AppState => ({
  settings: {
    id: 'settings', updatedAt: 1, adult: false, country: 'other', hiddenTopics: [], hiddenChallenges: [], eveningTime: '18:00',
  },
  own: [], plan: [], saved: [], runs: [], weeks: [], runWeeks: [], checkIns: [], boons: [], pauses: [], badges: [], keptChecks: [], clearances: [], people: [], outings: [],
})

const amount = { text: '20 minutes', activeDays: 4 as const, target: 20, unit: 'minutes', asks: 'time' as const }

const setup = {
  challengeId: 'own:1', level: 'own' as const, ownAmount: { text: '20 minutes', target: 20, unit: 'minutes' },
  cue: { text: 'After lunch', time: '13:00' }, detail: 'Vespers',
}

/** One record with every optional field in every table, and two tombstones. */
export const fullState = (): AppState => ({
  settings: { ...emptyState().settings, updatedAt: 5, adult: true, startOn: '2027-01-04', planSeed: 7, country: 'GB', hiddenTopics: ['money'], hiddenChallenges: ['lib:x'] },
  own: [{
    id: 'own:1', updatedAt: 5, source: 'own', suit: 'mind', name: 'Sketch', title: 'Sketch something', standard: amount, light: amount,
    checkType: 'timer', topics: ['phones'], safety: 'workout', food: false, workout: true, evening: false, boonCover: true, note: 'n',
    morning: true, thenDays: 1, eightWeeks: true, removed: true,
  }],
  plan: [{
    id: '2027-01-11', updatedAt: 5, ...setup, chosen: true, cleared: true, moved: true, unanswered: true, joins: true, skipped: ['lib:x'],
    outcome: 'madeRoom', gaveWay: 'own:1',
  }],
  saved: [{ id: 'own:1', updatedAt: 5, ...setup }],
  runs: [{
    id: 'r1', updatedAt: 5, ...setup,
    startedOn: '2027-01-04', state: 'finished', endedOn: '2027-01-11', askHabitAt: 10, asksFirst: true,
  }],
  weeks: [{ id: '2027-01-04', updatedAt: 5, reviewedOn: '2027-01-11' }],
  runWeeks: [{ id: '2027-01-04:r1', updatedAt: 5, weekId: '2027-01-04', runId: 'r1', amount, level: 'own', switchedToLight: false, result: 'covered' }],
  checkIns: [
    { id: 'r1:2027-01-04', updatedAt: 5, runId: 'r1', date: '2027-01-04', value: 20, text: 'Grüße ✏️\nline two', person: 'Sam' },
    { id: 'r1:2027-01-06', updatedAt: 6, deleted: true } as never,
    { id: 'r1:2027-01-07', updatedAt: 5, runId: 'r1', date: '2027-01-07', rest: true },
  ],
  boons: [
    { id: 'cover:r1:2027-01-05', updatedAt: 6, kind: 'cover', amount: -1, date: '2027-01-05', runId: 'r1' },
    { id: 'pause:p1', updatedAt: 7, kind: 'pause', amount: -1, date: '2027-01-12', pauseId: 'p1' },
    { id: 'start', updatedAt: 4, kind: 'start', amount: 1, date: '2027-01-04' },
  ],
  pauses: [{ id: 'p1', updatedAt: 7, kind: 'holiday', from: '2027-01-12', backOn: '2027-01-19' }],
  badges: [{ id: 'firstOwn', updatedAt: 5, earnedOn: '2027-01-04' }],
  keptChecks: [{ id: 'r1:2027-01-11', updatedAt: 5, runId: 'r1', date: '2027-01-11', stillDoing: true }],
  clearances: [{ id: 'r1:p1', updatedAt: 5, runId: 'r1', pauseId: 'p1' }],
  people: [
    { id: 'h1', updatedAt: 5, name: 'Sam', kind: 'friend', phone: '000' },
    { id: 'h2', updatedAt: 8, deleted: true } as never,
  ],
  outings: [{ id: 'o1', updatedAt: 5, what: 'Walk', date: '2027-01-09', time: '10:00', withWhom: 'Sam' }],
})

/** Just enough rules to drive the store. The real engine has its own tests. */
export const fakeEngine: Engine = {
  initialState: (at) => ({ ...emptyState(), settings: { ...emptyState().settings, updatedAt: at.getTime() } }),
  reduce(state: AppState, command: Command, at: Date): ReduceResult {
    const updatedAt = at.getTime()
    const ok = (...changes: Change[]): ReduceResult => ({ ok: true, changes })
    switch (command.type) {
      case 'completeSetup':
        return ok(
          { table: 'settings', record: { ...state.settings, adult: true, updatedAt } as never },
          { table: 'boons', record: { id: 'start', updatedAt, kind: 'start', amount: 1, date: '2027-01-04' } as never },
        )
      case 'coverDay': {
        const balance = state.boons.reduce((sum, entry) => sum + entry.amount, 0)
        if (balance < 1) return { ok: false, reason: 'noBoons' }
        const id = `cover:${command.runId}:${command.date}`
        return ok({ table: 'boons', record: { id, updatedAt, kind: 'cover', amount: -1, date: command.date } as never })
      }
      case 'savePerson':
        return ok({ table: 'people', record: { ...command.person, id: command.id ?? 'h1', updatedAt } as never })
      case 'deletePerson': {
        const person = state.people.find((p) => p.id === command.id)
        return ok({ table: 'people', record: { ...person!, deleted: true, updatedAt } })
      }
      default:
        return { ok: false, reason: 'notAllowed' }
    }
  },
  apply: (state) => state,
  catchUp: (state) => state,
  todayView: (state, at) => ({
    mode: state.settings.adult ? 'choose' : 'setup', date: at.toDateString(), weekIndex: 0, dayOfWeek: 1, newCardStartsOn: '2027-01-04', cards: [],
    boons: state.boons.reduce((sum, entry) => sum + entry.amount, 0), keptDue: [], bringBack: [], askSafety: [], suggestLightAfterPause: false,
  }),
  yearView: (_state, _at, year = 2027) => ({ cells: [], details: [], weeksLeft: 0, years: [year], year, challenges: [], badges: [], coming: [], saved: [] }),
  boonsView: (state) => ({ balance: state.boons.reduce((sum, e) => sum + e.amount, 0), max: 4, coverable: [], swappable: [], restartable: [], longestHoliday: 0 }),
  nextWeek: () => undefined,
  pausedCards: () => [],
  blocked: () => undefined,
  safetyKinds: () => [],
  allChallenges: (): Challenge[] => [],
}
