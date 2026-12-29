import { useState } from 'react'
import { engine } from '../../domain/engine'
import { difficultyOf } from '../../domain/library/difficulty'
import { TIPS } from '../../domain/library/tips'
import type { AppState, Challenge } from '../../domain/types'
import { useNav } from '../../nav'
import { useAppState, useNow, useYear } from '../../store'
import { Badge, Button, CardIcon, Field, Notice, Screen, Sheet, SUIT_NAMES } from '../../ui'
import { useCardFilter } from './Filter'
import { HiddenCards } from './HiddenCards'
import { DIFFICULTY, SUITS, amountText, refusalText, send } from './text'
import './cards.css'

function CardList({ cards, onOpen }: { cards: Challenge[]; onOpen: (id: string) => void }) {
  return (
    <ul className="cd-list">
      {cards.map((c) => (
        <li key={c.id}>
          <button type="button" className={`cd-row ui-suit-${c.suit}`} onClick={() => onOpen(c.id)}>
            <CardIcon card={c} label={SUIT_NAMES[c.suit]} />
            <span className="cd-text">
              <b>{c.title}</b>
              <small>{amountText(c.standard)}</small>
              <small>Light: {amountText(c.light)}</small>
              {c.safety && <span className="cd-mark">Safety check</span>}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/** The cards to browse: not hidden, and on no topic that is left out (D17). */
export function browsable(state: AppState) {
  const { hiddenChallenges, hiddenTopics } = state.settings
  const shown = engine.allChallenges(state).filter((c) => !hiddenChallenges.includes(c.id))
  const kept = shown.filter((c) => c.source === 'own' || !c.topics.some((t) => hiddenTopics.includes(t)))
  return { kept, leftOut: shown.length - kept.length }
}

export function CardsScreen() {
  const { open } = useNav()
  const state = useAppState()
  const saved = useYear()?.saved.length ?? 0
  const [search, setSearch] = useState('')
  const { kept, leftOut } = state ? browsable(state) : { kept: [], leftOut: 0 }
  const filter = useCardFilter(state, kept)
  if (!state) return null

  const words = search.trim().toLowerCase()
  const found = kept.filter(
    (c) => filter.matches(c) && (!words || `${c.title} ${c.name} ${SUIT_NAMES[c.suit]}`.toLowerCase().includes(words)),
  )
  const narrowed = words || filter.on
  const own = found.filter((c) => c.source === 'own')
  const show = (id: string) => open('card', id)

  return (
    <Screen title="Cards">
      <Field label="Search the cards" type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {filter.panel}
      <Button onClick={() => open('own')}>Write your own</Button>
      {saved > 0 && (
        <Button variant="outline" onClick={() => open('saved')}>
          Saved for later ({saved})
        </Button>
      )}
      <p className={filter.on ? 'ui-quiet' : 'ui-sr'} role="status">
        {narrowed ? `${found.length} ${found.length === 1 ? 'card' : 'cards'} found` : ''}
      </p>
      {found.length === 0 && (
        <p>{!kept.length ? 'Every card is hidden. Bring some back below.' : filter.on ? 'No card matches. Clear the filter, or write your own.' : 'No card matches. Try another word, or write your own.'}</p>
      )}
      {own.length > 0 && (
        <section className="ui-stackv" aria-labelledby="cd-own">
          <h2 id="cd-own">Your own cards</h2>
          <CardList cards={own} onOpen={show} />
        </section>
      )}
      {SUITS.map((suit) => {
        const cards = found.filter((c) => c.source === 'library' && c.suit === suit)
        return (
          cards.length > 0 && (
            <section key={suit} className="ui-stackv" aria-labelledby={`cd-${suit}`}>
              <h2 id={`cd-${suit}`}>{SUIT_NAMES[suit]}</h2>
              <CardList cards={cards} onOpen={show} />
            </section>
          )
        )
      })}
      {leftOut > 0 && (
        <p className="ui-quiet">
          {leftOut === 1 ? 'One card is' : `${leftOut} cards are`} left out because of your topics. You can change them
          in Settings.
        </p>
      )}
      {leftOut > 0 && (
        <Button variant="quiet" onClick={() => open('settings')}>
          Open Settings
        </Button>
      )}
      <HiddenCards state={state} />
    </Screen>
  )
}

function TipBox({ challengeId }: { challengeId: string }) {
  const tip = TIPS[challengeId]
  if (!tip) return null
  return (
    <section className="cd-tip" aria-labelledby="cd-tip">
      <h3 id="cd-tip">Tip</h3>
      <p>{tip.text}</p>
      {tip.steps && (
        <ol>
          {tip.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      )}
      {tip.link && (
        <a href={tip.link.url} target="_blank" rel={`noopener noreferrer${tip.link.ad ? ' sponsored' : ''}`}>
          {tip.link.label} {tip.link.ad && <Badge>Ad</Badge>}
        </a>
      )}
      {tip.link?.ad && <p className="ui-quiet">We may earn money if you sign up there. It costs you nothing extra.</p>}
    </section>
  )
}

export function CardSheet({ challengeId }: { challengeId: string }) {
  const { open, close, toast } = useNav()
  const state = useAppState()
  const at = useNow()
  const [confirming, setConfirming] = useState(false)
  const [problem, setProblem] = useState<string>()

  const card = state && engine.allChallenges(state).find((c) => c.id === challengeId)
  if (!state || !card) {
    return (
      <Sheet title="Card" onClose={close}>
        {state && <p>{refusalText('unknownChallenge')}</p>}
      </Sheet>
    )
  }

  const level = difficultyOf(card)
  const hidden = state.settings.hiddenChallenges.includes(card.id)
  const reason = engine.blocked(state, card.id, at)

  async function hide() {
    const failed = await send({ type: 'hideChallenge', challengeId: card!.id })
    setProblem(failed)
  }

  async function remove() {
    const failed = await send({ type: 'deleteOwn', id: card!.id })
    setConfirming(false)
    setProblem(failed)
    if (!failed) {
      close()
      toast('Card deleted.')
    }
  }

  return (
    <Sheet title={card.title} onClose={close}>
      <p className={`cd-suit ui-suit-${card.suit}`}>
        <CardIcon card={card} />
        {SUIT_NAMES[card.suit]}
        {card.safety && <Badge>Safety check</Badge>}
        {card.food && <Badge>Food</Badge>}
        {level && <Badge>{DIFFICULTY[level]}</Badge>}
      </p>
      <dl className="cd-amounts">
        <div>
          <dt>Standard</dt>
          <dd>{amountText(card.standard)}</dd>
        </div>
        <div>
          <dt>Light</dt>
          <dd>{amountText(card.light)}</dd>
        </div>
      </dl>
      {card.note && <p className="ui-quiet">{card.note}</p>}
      <TipBox challengeId={card.id} />
      {card.safety && <p>There’s a short safety check before this one starts.</p>}
      {!card.boonCover && <p>A boon can’t cover a day on this card.</p>}

      {hidden ? (
        <>
          <p>You’ve hidden this card, so we won’t suggest it.</p>
          <Button onClick={() => void send({ type: 'unhideChallenge', challengeId: card.id }).then(setProblem)}>
            Unhide this card
          </Button>
        </>
      ) : reason ? (
        <Notice title="Not right now">{refusalText(reason)}</Notice>
      ) : (
        <Button onClick={() => open('choose', card.id)}>Plan this card</Button>
      )}

      {card.source === 'own' && (
        <Button variant="outline" onClick={() => open('own', card.id)}>
          Edit
        </Button>
      )}
      {!hidden && (
        <Button variant="quiet" onClick={() => void hide()}>
          Hide this card
        </Button>
      )}
      {card.source === 'own' &&
        (confirming ? (
          <Notice
            title="Delete this card?"
            actions={[
              <Button key="yes" variant="outline" onClick={() => void remove()}>
                Yes, delete it
              </Button>,
              <Button key="no" variant="outline" onClick={() => setConfirming(false)}>
                Keep it
              </Button>,
            ]}
          >
            Past weeks stay in your year.
          </Notice>
        ) : (
          <Button variant="quiet" onClick={() => setConfirming(true)}>
            Delete this card
          </Button>
        ))}
      {problem && <p role="alert">{problem}</p>}
    </Sheet>
  )
}
