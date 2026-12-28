import { useState } from 'react'
import { addDays } from '../../domain/engine/dates'
import type { BadgeKind, Challenge, LocalDate, PlannedCard, WeekResult, YearDetail } from '../../domain/types'
import { useNav } from '../../nav'
import { useYear } from '../../store'
import { Button, ChipGroup, Notice, Screen, SUIT_NAMES, SuitIcon, WeekChip, WeekPips, YearGrid } from '../../ui'
import { amountText } from '../cards/text'
import { Rows } from '../choose/rows'
import { longDate as weekDate, shortDate } from '../choose/text'
import { usePlan, type Plan } from '../choose/usePlan'
import { BADGES } from './badges'
import './year.css'

const STATE_WORDS = { full: 'Full week', covered: 'Week covered', short: 'Short week', empty: 'Empty', paused: 'Paused', review: 'To look back on', now: 'This week', open: 'Coming' }
const RESULT_WORDS: Record<WeekResult, string> = { full: 'Full week', covered: 'Week covered', short: 'Short week', empty: 'Nothing checked in', paused: 'Paused' }
/** How many coming cards are listed. The others are a tap away in the year. */
const SHOWN = 3

const longDate = (date: LocalDate) => {
  const [y, m, d] = date.split('-').map(Number)
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(y!, m! - 1, d))
}

/** '5–11 April', or '29 March – 4 April' */
function range(from: LocalDate) {
  const to = addDays(from, 6)
  return from.slice(5, 7) === to.slice(5, 7) ? `${Number(from.slice(8))}–${shortDate(to)}` : `${shortDate(from)} – ${shortDate(to)}`
}

interface WeekProps {
  index: number
  monday: LocalDate
  state: keyof typeof STATE_WORDS
  detail?: YearDetail
  planned?: PlannedCard
  plan: Plan
}

function WeekDetail({ index, monday, state, detail, planned, plan }: WeekProps) {
  const { open } = useNav()
  const now = monday === plan.thisMonday
  const ask = plan.today.askSafety.find((a) => a.startsOn === monday)
  const changeable = planned !== undefined || monday > plan.thisMonday || (now && plan.today.cards.some((c) => c.canSwap))

  return (
    <section className="ui-stackv" aria-label={`Week ${index + 1}: ${STATE_WORDS[state]}`}>
      {detail?.pause && <p>{detail.pause === 'holiday' ? 'A holiday pause.' : 'A health pause.'} Nothing counted against you.</p>}
      {detail?.cards.map((card) => (
        <div key={card.runId} className="yr-row">
          <SuitIcon suit={card.suit} label={SUIT_NAMES[card.suit]} />
          <b>{card.title}</b>
          <span className="yr-sub">
            {card.result ? `${RESULT_WORDS[card.result]} · ` : ''}
            {card.amount}. {card.count} of {card.needed} {card.needed === 1 ? 'day' : 'days'}
            {now ? ' so far' : ''}.
          </span>
          <WeekPips card={{ challenge: { suit: card.suit } as Challenge }} pips={card.pips} />
        </div>
      ))}
      {planned && !detail?.cards.length && (
        <div className="yr-row">
          <SuitIcon suit={planned.challenge.suit} label={SUIT_NAMES[planned.challenge.suit]} />
          <b>{planned.challenge.title}</b>
          <span className="yr-sub">{amountText(planned.amount)}</span>
        </div>
      )}
      {planned?.paused && <p>Your pause covers this week, so this card moves on.</p>}
      {!detail?.cards.length && !planned && <p>{monday < plan.thisMonday ? 'Nothing checked in.' : 'Nothing here yet.'}</p>}
      {ask && (
        <Notice
          title="There’s a short question before it starts"
          actions={
            <Button variant="outline" onClick={() => open('safety', ask.runId)}>
              Answer the safety question
            </Button>
          }
        />
      )}
      {changeable && (
        <Button variant="outline" onClick={() => open('week', monday)}>
          Change this week
        </Button>
      )}
    </section>
  )
}

export function YearScreen() {
  const { open } = useNav()
  const plan = usePlan()
  const [picked, setPicked] = useState<number>()
  const [selected, setSelected] = useState<number>()
  const chosen = useYear(picked)
  const current = plan?.year
  const view = picked === undefined ? current : chosen
  if (!plan || !current || !view) return null

  const startOn = plan.state.settings.startOn!
  const mondayOf = (i: number) => addDays(startOn, ((view.year - 1) * 52 + i) * 7)
  const index = selected ?? (view.year === current.year ? current.position - 1 : 0)
  const monday = mondayOf(index)
  const planned = plan.coming.find((w) => w.week === monday)
  // Next year shows once it is planned (D49).
  const years = plan.coming.length > current.coming.length ? current.year + 1 : current.year
  const coming = current.coming.filter((w) => w.week > plan.thisMonday).slice(0, SHOWN)

  const earned = new Map(view.badges.map((b) => [b.id, b.earnedOn]))
  const kinds = Object.keys(BADGES) as BadgeKind[]
  const toCome = kinds.filter((k) => !earned.has(k))

  /** One sentence for a cell of the grid. */
  const cellText = (i: number) => {
    const { state, suit } = view.cells[i]!
    const monday = mondayOf(i)
    const ran = view.details[i]?.cards.map((card) => card.title) ?? []
    const card = plan.coming.find((w) => w.week === monday)
    return [
      `Week ${i + 1}: ${STATE_WORDS[state]}`,
      ...(ran.length ? ran : [card?.challenge.title]),
      suit && SUIT_NAMES[suit],
      `${shortDate(monday)} to ${longDate(addDays(monday, 6))}`,
    ]
      .filter(Boolean)
      .join(', ')
  }

  return (
    <Screen title="Your year" right={<span className="yr-week">Week {current.position}</span>}>
      {current.year > 1 && <p className="ui-quiet">{`Year ${view.year}`}</p>}
      {years > 1 && (
        <ChipGroup
          legend="Which year"
          hideLegend
          options={Array.from({ length: years }, (_, i) => ({ value: i + 1, label: `Year ${i + 1}` }))}
          value={view.year}
          onChange={(year) => {
            setPicked(year === current.year ? undefined : year)
            setSelected(undefined)
          }}
        />
      )}
      <YearGrid cells={view.cells} cellLabel={cellText} selected={index} onSelect={setSelected} />
      <div className="yr-nav">
        <button type="button" className="ui-close" aria-label="Week before" disabled={index === 0} onClick={() => setSelected(index - 1)}>
          ‹
        </button>
        <p aria-live="polite">
          <b>Week {index + 1}</b>
          <span className="ui-quiet">
            {monday > plan.thisMonday ? `from ${weekDate(monday)}` : `${range(monday)}${monday === plan.thisMonday ? ' · this week' : ''}`}
          </span>
        </p>
        <button type="button" className="ui-close" aria-label="Week after" disabled={index === 51} onClick={() => setSelected(index + 1)}>
          ›
        </button>
      </div>
      <WeekDetail index={index} monday={monday} state={view.cells[index]!.state} detail={view.details[index]} planned={planned} plan={plan} />

      {view.year === current.year && coming.length > 0 && (
        <section className="ui-stackv" aria-labelledby="yr-coming">
          <h2 id="yr-coming">Coming cards</h2>
          <Rows
            rows={coming.map((w) => ({
              id: w.week,
              suit: w.challenge.suit,
              title: w.challenge.title,
              sub: `Week ${plan.weekNo(w.week)} · ${shortDate(w.week)}`,
              onClick: () => open('week', w.week),
            }))}
          />
        </section>
      )}
      {current.saved.length > 0 && (
        <Button variant="quiet" onClick={() => open('saved')}>
          Saved for later ({current.saved.length})
        </Button>
      )}

      {/* Above the lists, which grow every week. */}
      <Button variant="outline" onClick={() => open('settings')}>
        Settings
      </Button>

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
