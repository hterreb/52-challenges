/** People list and outing planner (features 15 and 16). */
import { engine } from '../../domain/engine'
import { localDate } from '../../domain/engine/dates'
import { dialable, kindFor, splitOutings, suggestPerson } from '../../domain/engine/people'
import { useNav } from '../../nav'
import { useAppState, useNow } from '../../store'
import { Button, Notice } from '../../ui'
import { lastText } from './PeopleSheet'
import { CallText, whenText } from './shared'
import { t } from '../../i18n'

export { OutingsSheet } from './OutingsSheet'
export { PeopleSheet } from './PeopleSheet'

/** Who to get in touch with, for a card of the 'person' type. Shows nothing for other challenges. In the card details, because Today must not scroll (D59). */
export function PersonSuggestion({ challengeId }: { challengeId: string }) {
  const state = useAppState()
  const today = localDate(useNow())
  const { open } = useNav()
  if (!state || engine.allChallenges(state).find((c) => c.id === challengeId)?.checkType !== 'person') return null
  const suggestion = suggestPerson(state.people, state.checkIns, today, challengeId)
  if (suggestion) {
    const { person, last } = suggestion
    return (
      <Notice title={t('You could get in touch with {name}', { name: person.name })} actions={dialable(person.phone) && <CallText person={person} />}>
        {lastText(last, today)}
      </Notice>
    )
  }
  const kind = kindFor(challengeId)
  // Someone fits but was contacted today: nothing more to suggest.
  if (state.people.some((p) => !kind || p.kind === kind)) return null
  return (
    <Button variant="quiet" onClick={() => open('people')}>
      {t(kind === 'friend' ? 'Add a friend to get a suggestion' : kind === 'relative' ? 'Add a relative to get a suggestion' : 'Add someone to get a suggestion')}
    </Button>
  )
}

/** In the details of “Plan an outing”. Shows nothing for other challenges. */
export function OutingHint({ challengeId }: { challengeId: string }) {
  const state = useAppState()
  const today = localDate(useNow())
  const { open } = useNav()
  if (!state || challengeId !== 'lib:book-outing') return null
  const next = splitOutings(state.outings, today).coming[0]
  return (
    <Notice
      title={next ? t('Next outing: {what}', { what: next.what }) : t('Plan it here')}
      actions={
        <Button variant="outline" onClick={() => open('outings')}>
          {next ? t('See your outings') : t('Open the outing planner')}
        </Button>
      }
    >
      {next ? whenText(next, today) : t('Choose a day and who to ask, then add it to your calendar.')}
    </Notice>
  )
}
