import { expect } from 'vitest'
import { localDate } from '../domain/engine/dates'
import type { CardSetup, Topic } from '../domain/types'
import { dispatch, now } from '../store'
import { db, loadRecords, replaceStored, TABLES } from '../store/db'
import { MONDAY, setClock } from './clock'
import { withCard } from './withCard'

/**
 * Set up on the Sunday before `MONDAY`, so that nothing runs yet. `startCard` goes on to Monday. There is one boon to
 * spend, as on a phone that was set up before D62.
 */
export async function setUpOnSunday(hiddenTopics: Topic[] = []) {
  setClock('2027-01-03')
  expect(await dispatch({ type: 'completeSetup', hiddenTopics, country: 'GB', seed: 1 })).toMatchObject({ ok: true })
  await db.table('boons').put({ id: 'start', kind: 'start', amount: 1, date: '2027-01-03', updatedAt: 0 })
}

/** This card starts this Monday, beside those that run already. Returns the run ID. */
export async function startCard(challengeId: string, card?: Partial<CardSetup>) {
  if (localDate(now()) < MONDAY) setClock()
  const { state, runId } = withCard(await loadRecords(), challengeId, now(), card)
  await db.transaction('rw', TABLES, () => replaceStored(state))
  expect(state.runs.map((r) => r.id)).toContain(runId)
  return runId
}

/** A card of the person's own, for tests that need something to save. */
export const writeCard = (name: string) =>
  dispatch({
    type: 'saveOwn',
    challenge: {
      suit: 'mind', name, title: name, standard: { text: '15 minutes', activeDays: 5 }, light: { text: '5 minutes', activeDays: 5 },
      checkType: 'tap', topics: [], food: false, workout: false, evening: false, boonCover: true,
    },
  })
