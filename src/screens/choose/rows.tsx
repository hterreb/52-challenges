import { CardIcon, SUIT_NAMES, type Face } from '../../ui'
import './choose.css'

export interface Row {
  id: string
  card: Face
  title: string
  sub: string
  /** What a tap does, if a chevron does not say it. */
  end?: string
  onClick: () => void
}

/** A list where the whole row is the button. */
export function Rows({ rows }: { rows: Row[] }) {
  return (
    <ul className="ch-rows">
      {rows.map((row) => (
        <li key={row.id}>
          <button type="button" className={`ch-pick ui-suit-${row.card.suit}`} onClick={row.onClick}>
            <CardIcon card={row.card} />
            <span className="ch-pick-text">
              <b>{row.title}</b>
              <small>{row.sub}</small>
              <span className="ui-sr">{SUIT_NAMES[row.card.suit]}</span>
            </span>
            <span className="ch-pick-end" aria-hidden={row.end ? undefined : true}>
              {row.end && `${row.end} `}›
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
