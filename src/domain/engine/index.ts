/** The rules of the app, as pure functions. `now` is always passed in. */
import type { AppState, Challenge, Change, Engine, ReviewDecision, Synced } from '../types'
import { library } from '../library'
import { screenOwn } from '../safety'
import { read } from './model'
import { openPlan } from './plan'
import { answerReview, catchUp, reduce, type Context } from './reduce'
import { boonsView, pausedCards, todayView, yearView } from './views'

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
  const context = (now: Date): Context => ({
    screenOwn,
    apply,
    read: (state) => read(state, library, screenOwn, now),
  })
  const model = (state: AppState, now: Date) => catchUp(context(now), state).m
  return {
    initialState: () => ({
      // updatedAt 0: a fresh install never overwrites real settings in a merge.
      settings: {
        id: 'settings', updatedAt: 0, adult: false, country: 'other',
        hiddenTopics: [], hiddenChallenges: [], eveningTime: '20:00',
      },
      own: [], plan: [], saved: [], runs: [], weeks: [], runWeeks: [], checkIns: [], boons: [],
      pauses: [], badges: [], keptChecks: [], clearances: [], people: [], outings: [],
    }),
    reduce: (state, command, now) => reduce(context(now), state, command, now),
    apply,
    catchUp: (state, now) => model(state, now).state,
    todayView: (state, now) => todayView(model(state, now)),
    yearView: (state, now, year) => yearView(model(state, now), year),
    boonsView: (state, now) => boonsView(model(state, now)),
    nextWeek: (state, now, decisions: ReviewDecision[] = []) => {
      const m = model(state, now)
      if (!m.settings.startOn) return undefined
      const answered = answerReview(context(now), m, decisions, now)
      return answered ? openPlan(answered).next(true) : todayView(m).next
    },
    pausedCards: (state, now, from, backOn) => pausedCards(model(state, now), from, backOn),
    blocked: (state, challengeId, now) => model(state, now).blocked(challengeId),
    safetyKinds: (state, card, now) => model(state, now).safetyKinds(card),
    allChallenges: (state) => read(state, library, screenOwn, new Date(0)).all,
  }
}

export const engine = createEngine({ library, screenOwn })
