import { useState, type ReactNode } from 'react'
import { goalLine } from '../domain/engine/views'
import type { CardView, LocalDate, Pip } from '../domain/types'
import { BARS, BoonSeal, MOON, SealShape, SuitIcon, SuitShape } from './marks'

/* Where the seven days sit, as [column, half row], Monday to Sunday from the top left. */
const SPOTS: [number, number][] = [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2], [0, 4], [2, 4]]

const filled = (p: Pip | undefined) => p === 'done' || p === 'rest' || p === 'covered'

/** The index of the pip that was filled since the card was first shown. */
function useStamp(runId: string, pips: Pip[]): number | undefined {
  const [seen, setSeen] = useState<{ runId: string; pips: Pip[]; stamp?: number }>({ runId, pips })
  if (seen.runId !== runId || seen.pips.join() !== pips.join()) {
    const i = seen.runId === runId && seen.pips.length === pips.length ? pips.findIndex((p, i) => filled(p) && !filled(seen.pips[i])) : -1
    setSeen({ runId, pips, stamp: i < 0 ? undefined : i })
  }
  return seen.stamp
}

function PipShape({ card, pip, stamp }: { card: Pick<CardView, 'challenge'>; pip: Pip; stamp?: boolean }) {
  return (
    <svg className={`ui-pip ui-pip--${pip}${stamp ? ' ui-stamp' : ''}`} viewBox="0 0 24 24" aria-hidden="true">
      {pip === 'covered' ? (
        <SealShape held />
      ) : pip === 'rest' || pip === 'paused' ? (
        <path d={pip === 'rest' ? MOON : BARS} />
      ) : (
        <SuitShape suit={card.challenge.suit} outline={pip !== 'done'} />
      )}
    </svg>
  )
}

function Corner({ card }: { card: CardView }) {
  return (
    <div className="ui-corner">
      <span className="ui-corner-n">{card.corner}</span>
      <SuitIcon suit={card.challenge.suit} />
    </div>
  )
}

/** 'Sat 9 Jan', from a local calendar day. */
function shortDate(date: LocalDate): string {
  const [y, m, d] = date.split('-').map(Number)
  const parts = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).formatToParts(new Date(y!, m! - 1, d))
  const get = (type: string) => parts.find((p) => p.type === type)?.value
  return `${get('weekday')} ${get('day')} ${get('month')}`
}

/**
 * '20 minutes, every day'. An amount that says how often by itself, such as 'Once a day', is not followed by the same
 * again, and 'None' is in the title already.
 */
function amountLine({ amount: { text }, needed, challenge }: CardView): string {
  const goal = goalLine(needed, challenge.workout)
  if (text === 'None') return goal
  if (challenge.workout || !/\b(every|daily|days?|evenings|week)\b/i.test(text)) return `${text}, ${goal[0]!.toLowerCase()}${goal.slice(1)}`
  return needed === 7 ? text : `${text}, ${goal.split(', ')[1]}`
}

interface CardProps {
  card: CardView
  compact?: boolean
  /** The line under the title. Default: the cue, which a “go without” card that lasts all day has none of (D39). */
  sub?: string
  paused?: { backOn?: LocalDate }
}

export function Card({ card, compact, sub = card.challenge.evening ? undefined : card.cue?.text, paused }: CardProps) {
  const stamp = useStamp(card.runId, card.pips)
  const veil = paused && (paused.backOn ? `Back on ${shortDate(paused.backOn)}` : 'Paused')
  const classes = ['ui-card', `ui-suit-${card.challenge.suit}`, compact && 'ui-card--compact', card.corner === 'K' && 'ui-card--kept', veil && 'ui-card--paused']
  return (
    <div className={classes.filter(Boolean).join(' ')} role="img" aria-label={veil ? `${card.label} ${veil}.` : card.label}>
      <div className="ui-card-head">
        <Corner card={card} />
        <div className="ui-card-name">
          <div className="ui-card-title">{card.challenge.title}</div>
          {sub && <div className="ui-card-sub">{sub}</div>}
          <div className="ui-card-goal">{amountLine(card)}</div>
        </div>
      </div>
      <div className="ui-card-body">
        <div className="ui-pips">
          {card.pips.map((pip, i) => {
            const [col, row] = SPOTS[i]!
            return (
              <div key={i} className="ui-spot" style={{ gridColumn: col + 1, gridRow: `${row + 1} / span 2` }}>
                <PipShape key={pip} card={card} pip={pip} stamp={stamp === i} />
                {pip === 'today' && !veil && <span className="ui-today">Today</span>}
              </div>
            )
          })}
        </div>
        {veil && (
          <div className="ui-veil">
            <BoonSeal />
            <span>{veil}</span>
          </div>
        )}
      </div>
      <div className="ui-card-foot">
        <Corner card={card} />
      </div>
    </div>
  )
}

/** The seven days of one week in a line, for the review of several weeks. Decorative: the words go beside it. */
export function WeekPips({ card, pips }: { card: Pick<CardView, 'challenge'>; pips: Pip[] }) {
  return (
    <span className={`ui-strip-pips ui-suit-${card.challenge.suit}`} aria-hidden="true">
      {pips.map((pip, i) => (
        <PipShape key={i} card={card} pip={pip} />
      ))}
    </span>
  )
}

/** What an older card shows when a newer one lies on it, with its own check. Without `onCheck` there is no check button: the top of a card that is not taken yet. */
export function CardStrip({ card, onCheck, onSelect }: { card: CardView; onCheck?: () => void; onSelect?: () => void }) {
  const stamp = useStamp(card.runId, card.pips)
  const off = card.doneToday ? !card.canUndo : !card.canCheckIn
  const info = (
    <>
      <Corner card={card} />
      <span className="ui-strip-name">
        <span className="ui-card-title">{card.challenge.title}</span>
        <span className="ui-strip-pips">
          {card.pips.map((pip, i) => (
            <PipShape key={`${i}${pip}`} card={card} pip={pip} stamp={stamp === i} />
          ))}
        </span>
        <span className="ui-card-goal">{card.opensAt ? `From ${card.opensAt}` : amountLine(card)}</span>
      </span>
    </>
  )
  return (
    <div className={`ui-strip ui-suit-${card.challenge.suit}`}>
      {onSelect ? (
        <button type="button" className="ui-strip-info" onClick={onSelect}>
          {/* One sentence to hear, as on the card. */}
          <span className="ui-sr">{`${card.label} Show this card.`}</span>
          <span className="ui-strip-look" aria-hidden="true">
            {info}
          </span>
        </button>
      ) : (
        <div className="ui-strip-info" role="img" aria-label={card.label}>
          {info}
        </div>
      )}
      {onCheck && (
        <button type="button" className="ui-check" aria-pressed={card.doneToday} aria-label={`Done for today: ${card.challenge.title}`} disabled={off} onClick={onCheck}>
          <svg viewBox="0 0 42 42" aria-hidden="true">
            <circle cx="21" cy="21" r="19" />
            {card.doneToday && <path d="M12 21l6.5 6.5L30.5 15" />}
          </svg>
        </button>
      )}
    </div>
  )
}

/** Overlaps its children: older strips first, the front card last. */
export function Stack({ children }: { children: ReactNode }) {
  return <div className="ui-deck">{children}</div>
}
