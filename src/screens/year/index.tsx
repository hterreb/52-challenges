import { useState } from 'react'
import { addDays } from '../../domain/engine/dates'
import type { BadgeKind, Challenge, LocalDate, PlannedCard, WeekResult, YearCell, YearDetail, YearView } from '../../domain/types'
import { useNav } from '../../nav'
import { useYear } from '../../store'
import { Button, CardIcon, ChipGroup, Notice, Screen, SUIT_NAMES, WeekChip, WeekPips, weekWords, YearGrid } from '../../ui'
import { Imprint } from '../settings'
import { amountText, send } from '../cards/text'
import { Rows } from '../choose/rows'
import { longDate as weekDate, shortDate, weekRange } from '../choose/text'
import { usePlan, type Plan } from '../choose/usePlan'
import { keptLine } from '../choose/Week'
import { BADGES } from './badges'
import { dateText, t, tn, tr, type Text } from '../../i18n'
import './year.css'

const RESULT_WORDS: Record<WeekResult, Text> = { full: 'Full week', covered: 'Week covered', short: 'Not finished', empty: 'Nothing checked in', paused: 'Paused' }
/** How many coming cards are listed. The others are a tap away in the year. */
const SHOWN = 3

const longDate = (date: LocalDate) => dateText(date, { day: 'numeric', month: 'long', year: 'numeric' })

/** '34 weeks left in 2027.' */
const weeksLeft = ({ weeksLeft: n, year, position }: YearView) =>
  position ? (n ? tn(n, '{n} week left in {year}.', '{n} weeks left in {year}.', { year }) : t('This is the last week of {year}.', { year })) : n ? t('{n} weeks to plan.', { n }) : t('{year} is over.', { year })

/** 'Kept as a habit: Go for a walk' */
const keptText = ({ kept }: YearCell) => kept?.length && t('Kept as a habit: {titles}', { titles: kept.map((c) => tr(c.title)).join(` ${t('and')} `) })

interface WeekProps {
  index: number
  cell: YearCell
  detail?: YearDetail
  planned?: PlannedCard
  plan: Plan
}

function WeekDetail({ index, cell, detail, planned, plan }: WeekProps) {
  const { open, toast } = useNav()
  const [problem, setProblem] = useState<string>()
  const monday = cell.week
  const now = monday === plan.thisMonday
  const ask = plan.today.askSafety.find((a) => a.startsOn === monday)
  const changeable = planned !== undefined || monday > plan.thisMonday || (now && plan.today.cards.some((c) => c.canSwap))

  const keep = async ({ challenge }: PlannedCard) => {
    const failed = await send({ type: 'keepWeek', week: monday })
    setProblem(failed)
    if (!failed) toast(keptLine(challenge.title, plan.weekNo(monday)))
  }

  return (
    <section className="ui-stackv" aria-label={t('Week {n}: {words}', { n: index + 1, words: weekWords(cell) })}>
      {detail?.pause && <p>{detail.pause === 'holiday' ? t('A holiday pause.') : t('A health pause.')} {t('Nothing counted against you.')}</p>}
      {detail?.cards.map((card) => (
        <div key={card.runId} className="yr-row">
          <CardIcon card={card.challenge} label={t(SUIT_NAMES[card.challenge.suit])} />
          <b>{tr(card.challenge.title)}</b>
          <span className="yr-sub">
            {card.result ? `${t(RESULT_WORDS[card.result])} · ` : ''}
            {tr(card.amount)}.{' '}
            {now
              ? tn(card.needed, '{count} of 1 day so far.', '{count} of {n} days so far.', { count: card.count })
              : tn(card.needed, '{count} of 1 day.', '{count} of {n} days.', { count: card.count })}
          </span>
          <WeekPips card={{ challenge: card.challenge as Challenge }} pips={card.pips} />
        </div>
      ))}
      {!!cell.kept?.length && <p>{keptText(cell)}.</p>}
      {planned && !detail?.cards.length && (
        <div className="yr-row">
          <CardIcon card={planned.challenge} label={t(SUIT_NAMES[planned.challenge.suit])} />
          <b>{tr(planned.challenge.title)}</b>
          <span className="yr-sub">{amountText(planned.amount)}</span>
        </div>
      )}
      {planned?.paused && <p>{t('Your pause covers this week, so this card moves on.')}</p>}
      {!detail?.cards.length && !planned && <p>{monday < plan.thisMonday ? t('Nothing checked in.') : t('Nothing here yet.')}</p>}
      {ask && (
        <Notice
          title={t('There’s a short question before it starts')}
          actions={
            <Button variant="outline" onClick={() => open('safety', ask.runId)}>
              {t('Answer the safety question')}
            </Button>
          }
        />
      )}
      {problem && <p role="alert">{problem}</p>}
      {planned?.canChange && !planned.chosen && <Button onClick={() => void keep(planned)}>{t('Keep this card')}</Button>}
      {changeable && (
        <Button variant="outline" onClick={() => open('week', monday)}>
          {t('Change this week')}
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

  // Someone who starts next Monday sees that week.
  const index = selected ?? Math.max((view.position ?? 1) - 1, view.cells.findIndex((c) => c.state !== 'before'))
  const cell = view.cells[index]!
  const monday = cell.week
  const planned = plan.coming.find((w) => w.week === monday)
  const coming = plan.coming.filter((w) => w.week > plan.thisMonday).slice(0, SHOWN)

  const earned = new Map(view.badges.map((b) => [b.id, b.earnedOn]))
  const kinds = Object.keys(BADGES) as BadgeKind[]
  const toCome = kinds.filter((k) => !earned.has(k))

  /** One sentence for a cell of the grid. */
  const cellText = (i: number) => {
    const cell = view.cells[i]!
    const ran = view.details[i]?.cards.map((card) => tr(card.challenge.title)) ?? []
    return [
      t('Week {n}: {words}', { n: i + 1, words: weekWords(cell) }),
      ...(ran.length ? ran : [cell.challenge && tr(cell.challenge.title)]),
      cell.challenge && t(SUIT_NAMES[cell.challenge.suit]),
      keptText(cell),
      t('{from} to {to}', { from: shortDate(cell.week), to: longDate(addDays(cell.week, 6)) }),
    ]
      .filter(Boolean)
      .join(', ')
  }

  return (
    <Screen title={t('Your year')} right={<span className="yr-week">{t('Week {week}', { week: plan.weekNo(plan.thisMonday) })}</span>}>
      <ChipGroup
        legend={t('Which year')}
        hideLegend
        options={view.years.map((year) => ({ value: year, label: String(year) }))}
        value={view.year}
        onChange={(year) => {
          setPicked(year)
          setSelected(undefined)
        }}
      />
      <p className="ui-quiet">{weeksLeft(view)}</p>
      <YearGrid cells={view.cells} cellLabel={cellText} selected={index} onSelect={setSelected} />
      <div className="yr-nav">
        <button type="button" className="ui-close" aria-label={t('Week before')} disabled={index === 0 || view.cells[index - 1]!.state === 'before'} onClick={() => setSelected(index - 1)}>
          ‹
        </button>
        <p aria-live="polite">
          <b>{t('Week {n}', { n: index + 1 })}</b>
          <span className="ui-quiet">
            {monday > plan.thisMonday ? t('from {date}', { date: weekDate(monday) }) : `${weekRange(monday)}${monday === plan.thisMonday ? ` · ${t('this week')}` : ''}`}
          </span>
        </p>
        <button type="button" className="ui-close" aria-label={t('Week after')} disabled={index === view.cells.length - 1} onClick={() => setSelected(index + 1)}>
          ›
        </button>
      </div>
      <WeekDetail key={monday} index={index} cell={cell} detail={view.details[index]} planned={planned} plan={plan} />

      {view.year === current.year && coming.length > 0 && (
        <section className="ui-stackv" aria-labelledby="yr-coming">
          <h2 id="yr-coming">{t('Coming cards')}</h2>
          <Rows
            rows={coming.map((w) => ({
              id: w.week,
              card: w.challenge,
              title: tr(w.challenge.title),
              sub: t('Week {week} · {date}', { week: plan.weekNo(w.week), date: shortDate(w.week) }),
              onClick: () => open('week', w.week),
            }))}
          />
        </section>
      )}
      {current.saved.length > 0 && (
        <Button variant="quiet" onClick={() => open('saved')}>
          {t('Saved for later ({n})', { n: current.saved.length })}
        </Button>
      )}

      {/* Above the lists, which grow every week. */}
      <Button variant="outline" onClick={() => open('settings')}>
        {t('Settings')}
      </Button>
      {/* Two taps from every screen (D66). */}
      <Imprint />

      <section className="ui-stackv" aria-labelledby="yr-cards">
        <h2 id="yr-cards">{t('Your challenges')}</h2>
        {view.challenges.length === 0 && <p className="ui-quiet">{t('Your cards will show up here.')}</p>}
        <ul className="yr-list">
          {view.challenges.map((c) => (
            <li key={c.runId} className="yr-row">
              <WeekChip n={c.corner} suit={c.challenge.suit} />
              <b>{tr(c.challenge.title)}</b>
              <span className="ui-quiet">
                {c.state === 'kept'
                  ? t('Kept')
                  : c.state === 'finished'
                    ? t('Finished')
                    : c.stage === 'steady'
                      ? t('Steady')
                      : tn(c.goodWeeks, '{n} good week', '{n} good weeks')}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="ui-stackv" aria-labelledby="yr-badges">
        <h2 id="yr-badges">
          {tn(earned.size, '{n} badge', '{n} badges')}
        </h2>
        <ul className="yr-list">
          {view.badges.map((b) => (
            <li key={b.id} className="yr-badge">
              <b>{t(BADGES[b.id].name)}</b>
              <span>{t(BADGES[b.id].how)}</span>
              <small className="ui-quiet">{longDate(b.earnedOn)}</small>
            </li>
          ))}
        </ul>
        {toCome.length > 0 && (
          <>
            <h3>{t('Still to come')}</h3>
            <ul className="yr-list">
              {toCome.map((k) => (
                <li key={k} className="yr-badge yr-badge--open">
                  <b>{t(BADGES[k].name)}</b>
                  <span>{t(BADGES[k].how)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </Screen>
  )
}
