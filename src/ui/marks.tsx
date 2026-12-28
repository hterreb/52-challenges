import type { Suit, YearCell } from '../domain/types'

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

/** Ten good weeks, with the two milestones. */
export function GoodWeekTrack({ goodWeeks }: { goodWeeks: number }) {
  const n = Math.min(10, goodWeeks)
  return (
    <div className="ui-track" role="img" aria-label={`${n} of 10 good weeks. Add a card at 4, kept at 10.`}>
      {Array.from({ length: 10 }, (_, i) => (
        <span key={i} className={i < n ? 'ui-mark ui-mark--on' : 'ui-mark'} />
      ))}
      <span className="ui-track-add">add a card</span>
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

const CELL_WORDS: Record<YearCell['state'], string> = {
  full: 'Full week',
  covered: 'Covered',
  short: 'Short week',
  empty: 'Empty',
  paused: 'Paused',
  review: 'To look back on',
  now: 'This week',
  open: 'Coming',
}

function MiniWeek({ state, suit }: YearCell) {
  const card = <rect className="ui-mini-card" x="1" y="1" width="20" height="28" rx="4" />
  return (
    <svg className={`ui-mini ui-mini--${state}${suit ? ` ui-suit-${suit}` : ''}`} viewBox="0 0 22 30" aria-hidden="true">
      {card}
      {state === 'covered' && <circle className="ui-mini-dot" cx="16" cy="6" r="4.4" />}
      {state === 'paused' && <path className="ui-mini-pause" d="M8 10.5V19.5M14 10.5V19.5" />}
      {(state === 'now' || state === 'open') && suit && (
        <g className="ui-mini-shape" transform="translate(5 9) scale(.5)">
          <SuitShape suit={suit} />
        </g>
      )}
    </svg>
  )
}

function yearLabel(cells: YearCell[]): string {
  const count = (s: YearCell['state']) => cells.filter((c) => c.state === s).length
  const now = cells.findIndex((c) => c.state === 'now')
  const parts = [`${count('full')} full`, `${count('covered')} covered`, `${count('short')} short`, `${count('empty')} empty`, `${count('paused')} paused`]
  return `Your year: ${parts.join(', ')}${now < 0 ? '' : `, this is week ${now + 1}`}.`
}

const KEY: YearCell[] = [
  { state: 'full', suit: 'body' },
  { state: 'covered', suit: 'body' },
  { state: 'short', suit: 'people' },
  { state: 'empty' },
  { state: 'paused' },
  { state: 'review', suit: 'mind' },
  { state: 'now', suit: 'mind' },
  { state: 'open', suit: 'body' },
]

interface YearGridProps {
  cells: YearCell[]
  /** With `onSelect`, every week is a button with its own text for screen readers. */
  cellLabel?: (index: number) => string
  selected?: number
  onSelect?: (index: number) => void
}

/** Four rows of 13 weeks, with the key. */
export function YearGrid({ cells, cellLabel, selected, onSelect }: YearGridProps) {
  return (
    <div className="ui-yeargrid">
      <div className={onSelect ? 'ui-year ui-year--tap' : 'ui-year'} role={onSelect ? 'group' : 'img'} aria-label={yearLabel(cells)}>
        {cells.map((c, i) =>
          onSelect ? (
            <button key={i} type="button" aria-label={cellLabel?.(i)} aria-pressed={i === selected} onClick={() => onSelect(i)}>
              <MiniWeek {...c} />
            </button>
          ) : (
            <MiniWeek key={i} {...c} />
          ),
        )}
      </div>
      <ul className="ui-yearkey">
        {KEY.map((c) => (
          <li key={c.state}>
            <MiniWeek {...c} />
            {CELL_WORDS[c.state]}
          </li>
        ))}
      </ul>
    </div>
  )
}
