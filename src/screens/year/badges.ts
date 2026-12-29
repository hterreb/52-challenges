import type { BadgeKind } from '../../domain/types'
import type { Text } from '../../i18n'

/** Every badge, in the order they usually arrive, with a sentence on how it is earned. */
export const BADGES: Record<BadgeKind, { name: Text; how: Text }> = {
  firstFullWeek: { name: 'First full week', how: 'Every day a card asked for, for one week.' },
  comeback: { name: 'Comeback', how: 'A check-in the day after a miss.' },
  firstOwn: { name: 'Your own card', how: 'The first card you write yourself.' },
  steady: { name: 'Steady', how: 'Four good weeks with one card.' },
  allSuits: { name: 'All four suits', how: 'A full week in Body, Go without, Mind, and People and plans.' },
  kept: { name: 'Kept', how: 'A habit you chose to keep.' },
  weeks13: { name: '13 weeks', how: 'Thirteen weeks played.' },
  weeks26: { name: '26 weeks', how: 'Twenty-six weeks played.' },
  weeks52: { name: '52 weeks', how: 'Fifty-two weeks played, a whole deck.' },
}
