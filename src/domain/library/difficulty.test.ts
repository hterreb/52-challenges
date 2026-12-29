import { expect, it } from 'vitest'
import { library } from '.'
import { difficultyOf } from './difficulty'

it('rates every library card, with enough on each level to filter by', () => {
  const levels = library.map(difficultyOf)
  expect(levels).not.toContain(undefined)
  for (const [level, least] of [['easy', 20], ['medium', 20], ['hard', 10]] as const) {
    expect(levels.filter((l) => l === level).length, level).toBeGreaterThanOrEqual(least)
  }
  // A typing mistake in an ID would turn that card into "medium" without a word.
  expect(levels.filter((l) => l === 'easy')).toHaveLength(25)
  expect(levels.filter((l) => l === 'hard')).toHaveLength(15)
})

it('does not rate a card the person wrote', () => {
  expect(difficultyOf({ id: 'own:1', source: 'own' })).toBeUndefined()
})
