/** The rules of the app, as pure functions. `now` is always passed in. */
import type { AppState, Challenge, Change, Engine, Synced } from '../types'
import { library } from '../library'
import { screenOwn } from '../safety'
import { read } from './model'
import { reduce } from './reduce'
import { boonsView, suggest, todayView, yearView } from './views'

export { holidayCost } from './model'

export interface EngineParts {
  library: Challenge[]
  screenOwn: typeof screenOwn
}

function apply(state: AppState, changes: Change[]): AppState {
  const next: Record<string, unknown> = { ...state }
  for (const { table, record } of changes) {
    if (table === 'settings') next.settings = record
    else {
      const list = next[table] as Synced[]
      const at = list.findIndex((r) => r.id === record.id)
      next[table] = at < 0 ? [...list, record] : list.map((r, i) => (i === at ? record : r))
    }
  }
  return next as unknown as AppState
}

export function createEngine({ library, screenOwn }: EngineParts): Engine {
  const model = (state: AppState, now: Date) => read(state, library, now)
  return {
    initialState: () => ({
      // updatedAt 0: a fresh install never overwrites real settings in a merge.
      settings: {
        id: 'settings', updatedAt: 0, adult: false, country: 'other',
        hiddenTopics: [], hiddenChallenges: [], eveningTime: '18:00',
      },
      own: [], runs: [], weeks: [], runWeeks: [], checkIns: [], boons: [],
      pauses: [], badges: [], keptChecks: [], people: [], outings: [],
    }),
    reduce: (state, command, now) =>
      reduce({ screenOwn, apply, read: (s) => model(s, now) }, state, command, now),
    apply,
    todayView: (state, now) =>
      todayView(model(state, now), (results) =>
        // The state as it would be once the week is closed, for the badges the review announces.
        model(
          apply(state, [
            ...results.map((record): Change => ({ table: 'runWeeks', record })),
            ...state.weeks
              .filter((w) => !w.reviewedOn && !w.deleted)
              .map((w): Change => ({ table: 'weeks', record: { ...w, reviewedOn: w.startedOn } as Synced })),
          ]),
          now,
        ),
      ),
    yearView: (state, now, year) => yearView(model(state, now), year),
    boonsView: (state, now) => boonsView(model(state, now)),
    suggest: (state, now, skip) => suggest(model(state, now), skip),
    blocked: (state, challengeId, now) => model(state, now).blocked(challengeId),
    allChallenges: (state) => model(state, new Date(0)).all,
  }
}

export const engine = createEngine({ library, screenOwn })
