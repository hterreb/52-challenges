/** How hard the standard version is for most people (D75). It is only for the filter on Cards: no rule and no random plan uses it. */
import type { Challenge } from '../types'

export type Difficulty = 'easy' | 'medium' | 'hard'

const EASY = [
  'walk', 'morning-stretch', 'stairs', 'water-with-meals', 'dance', 'balance', 'floss', 'morning-light', 'midday-rest',
  'takeaway', 'news',
  'pray', 'gratitude', 'breathing', 'read', 'learn', 'tidy', 'mood', 'draw-mood',
  'leave-the-house', 'plan-tomorrow', 'book-outing', 'share-memory', 'thank', 'compliment',
]
const HARD = [
  'work-out', 'cook-every-meal', 'overnight-fast',
  'alcohol', 'smoking', 'social-media', 'calls-and-texts', 'tv', 'single-use', 'negativity',
  'longer-prayer', 'longer-outside',
  'invite', 'say-hello', 'new-place',
]
const byId = new Map<string, Difficulty>([
  ...EASY.map((slug) => [`lib:${slug}`, 'easy'] as const),
  ...HARD.map((slug) => [`lib:${slug}`, 'hard'] as const),
])

/** Nothing for a card the person wrote: only they know. */
export const difficultyOf = ({ id, source }: Pick<Challenge, 'id' | 'source'>): Difficulty | undefined =>
  source === 'library' ? (byId.get(id) ?? 'medium') : undefined
