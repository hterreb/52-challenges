import { addDays } from '../domain/engine/dates'
import type { Challenge, Suit, YearCell } from '../domain/types'
import { CARD_ICONS, CROSS } from './cardIcons'

export const SUIT_NAMES: Record<Suit, string> = {
  body: 'Body',
  without: 'Go without',
  mind: 'Mind',
  people: 'People and plans',
}

/* 24 × 24 shapes from the design guide. */
const circle = (cx: number, r: number) => `M${cx} ${12 - r}a${r} ${r} 0 1 0 0 ${2 * r}a${r} ${r} 0 1 0 0 ${-2 * r}Z`
const PEAK = 'M1 21L8.6 4.6Q9.4 3 10.2 4.6L13.6 11.6L15.2 8.9Q16 7.6 16.8 8.9L23 21Z'
const RING = circle(12, 10) + circle(12, 4.8)
const PAIR = circle(8.4, 7) + circle(15.6, 7)
const SHAPES: Record<Suit, { solid: string; outline: string }> = {
  body: { solid: PEAK, outline: PEAK },
  without: { solid: RING, outline: RING },
  mind: {
    solid: 'M2 13.8A10 10 0 0 1 22 13.8ZM3.4 16.3H20.6a.95 .95 0 0 1 0 1.9H3.4a.95 .95 0 0 1 0-1.9ZM7.6 20.3H16.4a.95 .95 0 0 1 0 1.9H7.6a.95 .95 0 0 1 0-1.9Z',
    outline: 'M2.5 14.2A9.5 9.5 0 0 1 21.5 14.2ZM4 18.6H20',
  },
  people: { solid: PAIR, outline: PAIR },
}
/** A rest day or a day off, and a paused day (D50). */
export const MOON = 'M13.5 2.5A10 10 0 1 0 21.8 17A8.5 8.5 0 0 1 13.5 2.5Z'
export const BARS = 'M7 4h1a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM16 4h1a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Z'
const SEAL =
  'M12 2.3A2.81 2.81 0 0 1 16.85 3.6A2.81 2.81 0 0 1 20.4 7.15A2.81 2.81 0 0 1 21.7 12A2.81 2.81 0 0 1 20.4 16.85A2.81 2.81 0 0 1 16.85 20.4A2.81 2.81 0 0 1 12 21.7A2.81 2.81 0 0 1 7.15 20.4A2.81 2.81 0 0 1 3.6 16.85A2.81 2.81 0 0 1 2.3 12A2.81 2.81 0 0 1 3.6 7.15A2.81 2.81 0 0 1 7.15 3.6A2.81 2.81 0 0 1 12 2.3Z'

export function SuitShape({ suit, outline }: { suit: Suit; outline?: boolean }) {
  return <path d={SHAPES[suit][outline ? 'outline' : 'solid']} fillRule="evenodd" />
}

/** The suit's shape in its colour. Decorative unless it has a label. */
export function SuitIcon({ suit, label }: { suit: Suit; label?: string }) {
  return (
    <svg className={`ui-suit ui-suit-${suit}`} viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <SuitShape suit={suit} />
    </svg>
  )
}

export function SealShape({ held }: { held: boolean }) {
  if (!held) return <path className="ui-seal-empty" d={SEAL} />
  return (
    <>
      <path className="ui-seal-body" d={SEAL} />
      <circle className="ui-seal-dot" cx="12" cy="12" r="5.2" />
    </>
  )
}

/** A gold seal is a boon you hold, a dotted one is room for more. */
export function BoonSeal({ held = true }: { held?: boolean }) {
  return (
    <svg className="ui-seal" viewBox="0 0 24 24" aria-hidden="true">
      <SealShape held={held} />
    </svg>
  )
}

export function BoonRow({ balance, max = 4 }: { balance: number; max?: number }) {
  return (
    <div className="ui-boonrow" role="img" aria-label={`${balance} of ${max} boons`}>
      {Array.from({ length: max }, (_, i) => (
        <BoonSeal key={i} held={i < balance} />
      ))}
    </div>
  )
}

export function BoonBalance({ balance, onClick }: { balance: number; onClick: () => void }) {
  return (
    <button type="button" className="ui-balance" onClick={onClick} aria-label={`${balance} ${balance === 1 ? 'boon' : 'boons'}. Open boons`}>
      <BoonSeal />
      {balance}
    </button>
  )
}

/** Ten good weeks until a card is kept. The review says when a slot is open (D59). */
export function GoodWeekTrack({ goodWeeks }: { goodWeeks: number }) {
  const n = Math.min(10, goodWeeks)
  return (
    <div className="ui-track" role="img" aria-label={`${n} of 10 good weeks. Kept at 10.`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={i < n ? 'ui-mark ui-mark--on' : 'ui-mark'} />
      ))}
      <span className="ui-track-kept">kept</span>
    </div>
  )
}

/** The small numbered week card. Outlined up to week 4, then filled. K has a frame. */
export function WeekChip({ n, suit }: { n: number | 'K'; suit: Suit }) {
  const solid = n === 'K' || n > 4
  return (
    <svg className={`ui-weekchip ui-suit-${suit}${solid ? ' ui-weekchip--solid' : ''}`} viewBox="0 0 28 36" role="img" aria-label={`${n === 'K' ? 'Kept' : `Week ${n}`}, ${SUIT_NAMES[suit]}`}>
      <rect className="ui-weekchip-card" x="1" y="1" width="26" height="34" rx="5" />
      {n === 'K' && <rect className="ui-weekchip-frame" x="4" y="4" width="20" height="28" rx="2.5" />}
      <text x="14" y="23.5" textAnchor="middle">
        {n}
      </text>
    </svg>
  )
}

/** What an icon needs to know of a card. */
export type Face = Pick<Challenge, 'id' | 'suit' | 'title'>

/**
 * The icon of a card on a 24 × 24 grid, in `--art` on `--ground` (D64). A card the person wrote shows its first letter,
 * with the suit small beside it.
 */
function CardArt({ id, suit, title }: Face) {
  const icon = CARD_ICONS[id.replace('lib:', '')]
  if (!icon) {
    return (
      <g className="ui-art-own">
        <text x="10.3" y="16" textAnchor="middle">
          {[...title.trim()][0]?.toUpperCase()}
        </text>
        <g transform="translate(11.6 11.6) scale(.52)">
          <SuitShape suit={suit} />
        </g>
      </g>
    )
  }
  return (
    <g className="ui-art">
      <path d={icon} />
      {suit === 'without' && (
        <>
          <circle cx="18.5" cy="18.5" r="6.4" />
          <path d={CROSS} />
        </>
      )}
    </g>
  )
}

/** Decorative unless it has a label. */
export function CardIcon({ card, label }: { card: Face; label?: string }) {
  return (
    <svg className={`ui-cardicon ui-suit-${card.suit}`} viewBox="0 0 24 24" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <CardArt {...card} />
    </svg>
  )
}

type Look = Omit<YearCell, 'week'>

const CELL_WORDS: Record<YearCell['state'], string> = {
  before: 'Before you started',
  full: 'Full week',
  covered: 'Week covered',
  short: 'Not finished',
  empty: 'Not finished',
  paused: 'Paused',
  review: 'To look back on',
  now: 'This week',
  open: 'Recommended',
}

/** How a week ended, or what it waits for. */
export const weekWords = ({ state, light, chosen, challenge }: Look) => {
  if (state === 'open') return chosen ? 'Planned by you' : challenge ? CELL_WORDS.open : 'Nothing planned'
  if (light) return state === 'full' ? 'Light week' : 'Light week, covered'
  return CELL_WORDS[state]
}

/** Each kind of week has a shape of its own, not only a colour (D64). Finished: a gold outline. Not finished: an X (D68). */
function MiniWeek({ state, challenge, light, chosen }: Look) {
  if (state === 'before') return <svg className="ui-mini" viewBox="0 0 40 52" aria-hidden="true" />
  const kind = state === 'open' && chosen ? 'chosen' : state === 'empty' ? 'short' : state
  const card = <rect className="ui-mini-card" x="1.5" y="1.5" width="37" height="49" rx="6" />
  const face = (
    <>
      {card}
      {challenge && kind !== 'paused' && (
        <g className="ui-mini-art" transform="translate(5 11) scale(1.25)">
          <CardArt {...challenge} />
        </g>
      )}
    </>
  )
  return (
    <svg className={`ui-mini ui-mini--${kind}${challenge ? ` ui-suit-${challenge.suit}` : ''}`} viewBox="0 0 40 52" aria-hidden="true">
      {light ? (
        <>
          <g className="ui-mini-light" clipPath="url(#ui-week-upper)">
            {face}
          </g>
          <g clipPath="url(#ui-week-lower)">{face}</g>
        </>
      ) : (
        face
      )}
      {(kind === 'full' || kind === 'covered') && (
        <>
          <rect className="ui-mini-gold ui-mini-gold--edge" x="2" y="2" width="36" height="48" rx="5.5" />
          <rect className="ui-mini-gold" x="2" y="2" width="36" height="48" rx="5.5" />
        </>
      )}
      {kind === 'short' && <path className="ui-mini-x" d="M9 15L31 37M31 15L9 37" />}
      {kind === 'paused' && <path className="ui-mini-pause" d="M15 19V33M25 19V33" />}
      {kind === 'covered' && (
        <g transform="translate(23 -4) scale(.8)">
          <SealShape held />
        </g>
      )}
    </svg>
  )
}

function yearLabel(cells: YearCell[]): string {
  const count = (...states: YearCell['state'][]) => cells.filter((c) => states.includes(c.state)).length
  const now = cells.findIndex((c) => c.state === 'now')
  const parts = [`${count('full')} full`, `${count('covered')} covered`, `${count('short', 'empty')} not finished`, `${count('paused')} paused`]
  return `Your year: ${parts.join(', ')}${now < 0 ? '' : `, this is week ${now + 1}`}.`
}

const sample = (id: string, suit: Suit) => ({ id: `lib:${id}`, suit, title: '' })
const KEY: Look[] = [
  { state: 'full', challenge: sample('walk', 'body') },
  { state: 'covered', challenge: sample('walk', 'body') },
  { state: 'full', light: true, challenge: sample('read', 'mind') },
  { state: 'short', challenge: sample('invite', 'people') },
  { state: 'paused' },
  { state: 'review', challenge: sample('read', 'mind') },
  { state: 'now', challenge: sample('read', 'mind') },
  { state: 'open', chosen: true, challenge: sample('invite', 'people') },
  { state: 'open', challenge: sample('walk', 'body') },
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** The month of its Thursday, like its year. */
const monthOf = ({ week }: YearCell) => MONTHS[Number(addDays(week, 3).slice(5, 7)) - 1]!

interface YearGridProps {
  cells: YearCell[]
  /** With `onSelect`, every week is a button with its own text for screen readers. */
  cellLabel?: (index: number) => string
  selected?: number
  onSelect?: (index: number) => void
}

/** Rows of eight weeks, the month over its first week, and the key. */
export function YearGrid({ cells, cellLabel, selected, onSelect }: YearGridProps) {
  return (
    <div className="ui-yeargrid">
      <svg className="ui-yeardefs" aria-hidden="true">
        <clipPath id="ui-week-upper">
          <path d="M0 0H40V20L0 34Z" />
        </clipPath>
        <clipPath id="ui-week-lower">
          <path d="M0 34L40 20V52H0Z" />
        </clipPath>
      </svg>
      <div className="ui-year" role={onSelect ? 'group' : 'img'} aria-label={yearLabel(cells)}>
        {cells.map((c, i) => {
          const month = monthOf(c)
          return (
            <div key={c.week}>
              <span className="ui-year-month" aria-hidden="true">
                {i === 0 || monthOf(cells[i - 1]!) !== month ? month : ''}
              </span>
              {onSelect && c.state !== 'before' ? (
                <button type="button" aria-label={cellLabel?.(i)} aria-pressed={i === selected} onClick={() => onSelect(i)}>
                  <MiniWeek {...c} />
                </button>
              ) : (
                <MiniWeek {...c} />
              )}
            </div>
          )
        })}
      </div>
      <ul className="ui-yearkey">
        {KEY.map((c) => (
          <li key={weekWords(c)}>
            <MiniWeek {...c} />
            {weekWords(c)}
          </li>
        ))}
      </ul>
    </div>
  )
}
