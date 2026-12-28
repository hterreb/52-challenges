import { useState } from 'react'
import { addDays } from '../../domain/engine/dates'
import type { BadgeKind, LocalDate, WeekResult, YearView } from '../../domain/types'
import { useNav } from '../../nav'
import { useYear } from '../../store'
import { ChipGroup, Notice, Screen, SUIT_NAMES, WeekChip, YearGrid } from '../../ui'
import { BADGES } from './badges'
import './year.css'

const STATE_WORDS = { full: 'Full week', covered: 'Week covered', short: 'Short week', empty: 'Empty', paused: 'Paused', review: 'To look back on', now: 'This week', open: 'To come' }
const RESULT_WORDS: Record<WeekResult, string> = { full: 'Full week', covered: 'Week covered', short: 'Short week', empty: 'Nothing checked in', paused: 'Paused' }

const longDate = (date: LocalDate) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y!, m! - 1, d))
}

/** One sentence for a cell of the grid. */
function cellText(view: YearView, i: number) {
  const { state, suit } = view.cells[i]!
  const from = view.details[i]?.from
  return [`Week ${i + 1}: ${STATE_WORDS[state]}`, suit && SUIT_NAMES[suit], from && `from ${longDate(from)}`]
    .filter(Boolean)
    .join(', ')
}

function WeekDetail({ view, index }: { view: YearView; index: number }) {
  const detail = view.details[index]
  const { state } = view.cells[index]!
  return (
    <Notice title={`Week ${index + 1}: ${STATE_WORDS[state]}`}>
      {!detail ? (
        <p>Nothing here yet.</p>
      ) : (
        <>
          <p>
            {longDate(detail.from)} to {longDate(addDays(detail.from, 6))}
          </p>
          {detail.pause && <p>{detail.pause === 'holiday' ? 'A holiday pause.' : 'A health pause.'} Nothing counted against you.</p>}
          {detail.cards.map((card) => (
            <p key={card.runId}>
              <b>{card.title}</b>, {card.amount}. {card.count} of {card.needed} {card.needed === 1 ? 'day' : 'days'}
              {card.result ? `. ${RESULT_WORDS[card.result]}.` : state === 'now' ? ' so far.' : '.'}
            </p>
          ))}
        </>
      )}
    </Notice>
  )
}

export function YearScreen() {
  const { open } = useNav()
  const current = useYear()
  const [picked, setPicked] = useState<number>()
  const [selected, setSelected] = useState<number>()
  const chosen = useYear(picked)
  const view = picked === undefined ? current : chosen
  if (!current || !view) return null

  const earned = new Map(view.badges.map((b) => [b.id, b.earnedOn]))
  const kinds = Object.keys(BADGES) as BadgeKind[]
  const toCome = kinds.filter((k) => !earned.has(k))

  return (
    <Screen
      title="Your year"
      right={
        <button type="button" className="ui-close" onClick={() => open('settings')}>
          Settings
        </button>
      }
    >
      <p className="ui-quiet">
        {view.year === current.year ? `Week ${current.position} of 52` : `Year ${view.year}`}
        {view.year === current.year && current.year > 1 ? `, year ${current.year}` : ''}
      </p>
      {current.year > 1 && (
        <ChipGroup
          legend="Which year"
          hideLegend
          options={Array.from({ length: current.year }, (_, i) => ({ value: i + 1, label: `Year ${i + 1}` }))}
          value={view.year}
          onChange={(year) => {
            setPicked(year === current.year ? undefined : year)
            setSelected(undefined)
          }}
        />
      )}
      <YearGrid cells={view.cells} cellLabel={(i) => cellText(view, i)} selected={selected} onSelect={setSelected} />
      <div aria-live="polite">{selected !== undefined && <WeekDetail view={view} index={selected} />}</div>

      <section className="ui-stackv" aria-labelledby="yr-cards">
        <h2 id="yr-cards">Your challenges</h2>
        {view.challenges.length === 0 && <p className="ui-quiet">Your cards will show up here.</p>}
        <ul className="yr-list">
          {view.challenges.map((c) => (
            <li key={c.runId} className="yr-row">
              <WeekChip n={c.corner} suit={c.challenge.suit} />
              <b>{c.challenge.title}</b>
              <span className="ui-quiet">
                {c.state === 'kept'
                  ? 'Kept'
                  : c.state === 'finished'
                    ? 'Finished'
                    : c.stage === 'steady'
                      ? 'Steady'
                      : `${c.goodWeeks} good ${c.goodWeeks === 1 ? 'week' : 'weeks'}`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="ui-stackv" aria-labelledby="yr-badges">
        <h2 id="yr-badges">
          {earned.size} {earned.size === 1 ? 'badge' : 'badges'}
        </h2>
        <ul className="yr-list">
          {view.badges.map((b) => (
            <li key={b.id} className="yr-badge">
              <b>{BADGES[b.id].name}</b>
              <span>{BADGES[b.id].how}</span>
              <small className="ui-quiet">{longDate(b.earnedOn)}</small>
            </li>
          ))}
        </ul>
        {toCome.length > 0 && (
          <>
            <h3>Still to come</h3>
            <ul className="yr-list">
              {toCome.map((k) => (
                <li key={k} className="yr-badge yr-badge--open">
                  <b>{BADGES[k].name}</b>
                  <span>{BADGES[k].how}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </Screen>
  )
}
