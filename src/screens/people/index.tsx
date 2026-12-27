/** People list and outing planner (features 15 and 16). */
import { engine } from '../../domain/engine'
import { localDate } from '../../domain/engine/dates'
import { kindFor, splitOutings, suggestPerson } from '../../domain/engine/people'
import { useNav } from '../../nav'
import { useAppState, useNow } from '../../store'
import { Button, Notice } from '../../ui'
import { lastText } from './PeopleSheet'
import { CallText, whenText } from './shared'

export { OutingsSheet } from './OutingsSheet'
export { PeopleSheet } from './PeopleSheet'

/** People to suggest for a check-in of the 'person' type. Shows nothing for other challenges. */
export function PersonSuggestion({ challengeId, onPick }: { challengeId: string; onPick(name: string): void }) {
  const state = useAppState()
  const today = localDate(useNow())
  const { open } = useNav()
  if (!state || engine.allChallenges(state).find((c) => c.id === challengeId)?.checkType !== 'person') return null
  const suggestion = suggestPerson(state.people, state.checkIns, today, challengeId)
  if (suggestion) {
    const { person, last } = suggestion
    return (
      <Notice
        title={`You could get in touch with ${person.name}`}
        actions={
          <>
            <Button variant="outline" onClick={() => onPick(person.name)}>
              Choose {person.name}
            </Button>
            <CallText person={person} />
          </>
        }
      >
        {lastText(last, today)}
      </Notice>
    )
  }
  const kind = kindFor(challengeId)
  // Someone fits but was contacted today: nothing more to suggest.
  if (state.people.some((p) => !kind || p.kind === kind)) return null
  return (
    <Button variant="quiet" onClick={() => open('people')}>
      Add {kind ? `a ${kind}` : 'someone'} to get a suggestion
    </Button>
  )
}

/** Shown with “Book an outing” and “Go on an outing”. Shows nothing for other challenges. */
export function OutingHint({ challengeId }: { challengeId: string }) {
  const state = useAppState()
  const today = localDate(useNow())
  const { open } = useNav()
  if (!state || (challengeId !== 'lib:book-outing' && challengeId !== 'lib:go-on-outing')) return null
  const next = splitOutings(state.outings, today).coming[0]
  return (
    <Notice
      title={next ? `Next outing: ${next.what}` : 'Plan it here'}
      actions={
        <Button variant="outline" onClick={() => open('outings')}>
          {next ? 'See your outings' : 'Open the outing planner'}
        </Button>
      }
    >
      {next ? whenText(next, today) : 'Choose a day and who to ask, then add it to your calendar.'}
    </Notice>
  )
}
