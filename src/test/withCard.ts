import { engine } from '../domain/engine'
import { localDate, mondayOf } from '../domain/engine/dates'
import { runIdOf } from '../domain/engine/plan'
import type { AppState, CardSetup, PlanWeek } from '../domain/types'

/** This card starts this Monday, beside those that run already, with its safety check passed. */
export function withCard(state: AppState, challengeId: string, now: Date, card: Partial<CardSetup> = {}) {
  const monday = mondayOf(localDate(now))
  const record: PlanWeek = {
    id: monday, challengeId, level: 'standard', ...card, chosen: true, cleared: true, joins: true, updatedAt: now.getTime(),
  }
  return { state: engine.catchUp(engine.apply(state, [{ table: 'plan', record }]), now), runId: runIdOf(monday, challengeId) }
}
