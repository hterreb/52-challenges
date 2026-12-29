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
import { t, tn, tr } from '../../i18n'
import './cards.css'

function CardList({ cards, onOpen }: { cards: Challenge[]; onOpen: (id: string) => void }) {
  return (
    <ul className="cd-list">
      {cards.map((c) => (
        <li key={c.id}>
          <button type="button" className={`cd-row ui-suit-${c.suit}`} onClick={() => onOpen(c.id)}>
            <CardIcon card={c} label={t(SUIT_NAMES[c.suit])} />
            <span className="cd-text">
              <b>{tr(c.title)}</b>
              <small>{amountText(c.standard)}</small>
              <small>{t('Light: {light}', { light: amountText(c.light) })}</small>
              {c.safety && <span className="cd-mark">{t('Safety check')}</span>}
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
    (c) => filter.matches(c) && (!words || `${tr(c.title)} ${tr(c.name)} ${t(SUIT_NAMES[c.suit])}`.toLowerCase().includes(words)),
  )
  const narrowed = words || filter.on
  const own = found.filter((c) => c.source === 'own')
  const show = (id: string) => open('card', id)

  return (
    <Screen title={t('Cards')}>
      <Field label={t('Search the cards')} type="search" value={search} onChange={(e) => setSearch(e.target.value)} />
      {filter.panel}
      <Button onClick={() => open('own')}>{t('Write your own')}</Button>
      {saved > 0 && (
        <Button variant="outline" onClick={() => open('saved')}>
          {t('Saved for later ({saved})', { saved })}
        </Button>
      )}
      <p className={filter.on ? 'ui-quiet' : 'ui-sr'} role="status">
        {narrowed ? tn(found.length, '{n} card found', '{n} cards found') : ''}
      </p>
      {found.length === 0 && (
        <p>{!kept.length ? t('Every card is hidden. Bring some back below.') : filter.on ? t('No card matches. Clear the filter, or write your own.') : t('No card matches. Try another word, or write your own.')}</p>
      )}
      {own.length > 0 && (
        <section className="ui-stackv" aria-labelledby="cd-own">
          <h2 id="cd-own">{t('Your own cards')}</h2>
          <CardList cards={own} onOpen={show} />
        </section>
      )}
      {SUITS.map((suit) => {
        const cards = found.filter((c) => c.source === 'library' && c.suit === suit)
        return (
          cards.length > 0 && (
            <section key={suit} className="ui-stackv" aria-labelledby={`cd-${suit}`}>
              <h2 id={`cd-${suit}`}>{t(SUIT_NAMES[suit])}</h2>
              <CardList cards={cards} onOpen={show} />
            </section>
          )
        )
      })}
      {leftOut > 0 && (
        <p className="ui-quiet">
          {tn(leftOut, 'One card is left out because of your topics.', '{n} cards are left out because of your topics.')}{' '}
          {t('You can change them in Settings.')}
        </p>
      )}
      {leftOut > 0 && (
        <Button variant="quiet" onClick={() => open('settings')}>
          {t('Open Settings')}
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
      <h3 id="cd-tip">{t('Tip')}</h3>
      <p>{tr(tip.text)}</p>
      {tip.steps && (
        <ol>
          {tip.steps.map((step) => (
            <li key={step}>{tr(step)}</li>
          ))}
        </ol>
      )}
      {tip.link && (
        <a href={tip.link.url} target="_blank" rel={`noopener noreferrer${tip.link.ad ? ' sponsored' : ''}`}>
          {tr(tip.link.label)} {tip.link.ad && <Badge>{t('Ad')}</Badge>}
        </a>
      )}
      {tip.link?.ad && <p className="ui-quiet">{t('We may earn money if you sign up there. It costs you nothing extra.')}</p>}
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
      <Sheet title={t('Card')} onClose={close}>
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
      toast(t('Card deleted.'))
    }
  }

  return (
    <Sheet title={tr(card.title)} onClose={close}>
      <p className={`cd-suit ui-suit-${card.suit}`}>
        <CardIcon card={card} />
        {t(SUIT_NAMES[card.suit])}
        {card.safety && <Badge>{t('Safety check')}</Badge>}
        {card.food && <Badge>{t('Food')}</Badge>}
        {level && <Badge>{t(DIFFICULTY[level])}</Badge>}
      </p>
      <dl className="cd-amounts">
        <div>
          <dt>{t('Standard')}</dt>
          <dd>{amountText(card.standard)}</dd>
        </div>
        <div>
          <dt>{t('Light')}</dt>
          <dd>{amountText(card.light)}</dd>
        </div>
      </dl>
      {card.note && <p className="ui-quiet">{tr(card.note)}</p>}
      <TipBox challengeId={card.id} />
      {card.safety && <p>{t('There’s a short safety check before this one starts.')}</p>}
      {!card.boonCover && <p>{t('A boon can’t cover a day on this card.')}</p>}

      {hidden ? (
        <>
          <p>{t('You’ve hidden this card, so we won’t suggest it.')}</p>
          <Button onClick={() => void send({ type: 'unhideChallenge', challengeId: card.id }).then(setProblem)}>
            {t('Unhide this card')}
          </Button>
        </>
      ) : reason ? (
        <Notice title={t('Not right now')}>{refusalText(reason)}</Notice>
      ) : (
        <Button onClick={() => open('choose', card.id)}>{t('Plan this card')}</Button>
      )}

      {card.source === 'own' && (
        <Button variant="outline" onClick={() => open('own', card.id)}>
          {t('Edit')}
        </Button>
      )}
      {!hidden && (
        <Button variant="quiet" onClick={() => void hide()}>
          {t('Hide this card')}
        </Button>
      )}
      {card.source === 'own' &&
        (confirming ? (
          <Notice
            title={t('Delete this card?')}
            actions={[
              <Button key="yes" variant="outline" onClick={() => void remove()}>
                {t('Yes, delete it')}
              </Button>,
              <Button key="no" variant="outline" onClick={() => setConfirming(false)}>
                {t('Keep it')}
              </Button>,
            ]}
          >
            {t('Past weeks stay in your year.')}
          </Notice>
        ) : (
          <Button variant="quiet" onClick={() => setConfirming(true)}>
            {t('Delete this card')}
          </Button>
        ))}
      {problem && <p role="alert">{problem}</p>}
    </Sheet>
  )
}
