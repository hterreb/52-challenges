import { useState } from 'react'
import { engine } from '../../domain/engine'
import type { AppState } from '../../domain/types'
import { Button } from '../../ui'
import { send } from './text'
import { t, tr } from '../../i18n'
import './cards.css'

/** Hidden cards with a way back. Used in Cards and in Settings. */
export function HiddenCards({ state }: { state: AppState }) {
  const [problem, setProblem] = useState<string>()
  const all = engine.allChallenges(state)
  const hidden = all.filter((c) => state.settings.hiddenChallenges.includes(c.id))
  return (
    <section className="ui-stackv" aria-labelledby="cd-hidden">
      <h3 id="cd-hidden">{t('Hidden cards')}</h3>
      {hidden.length === 0 && <p className="ui-quiet">{t('Nothing is hidden.')}</p>}
      <ul className="cd-list">
        {hidden.map((c) => (
          <li key={c.id} className="cd-hidden">
            <span>{tr(c.title)}</span>
            <Button
              variant="outline"
              aria-label={t('Unhide {title}', { title: tr(c.title) })}
              onClick={() => void send({ type: 'unhideChallenge', challengeId: c.id }).then(setProblem)}
            >
              {t('Unhide')}
            </Button>
          </li>
        ))}
      </ul>
      {problem && <p role="alert">{problem}</p>}
    </section>
  )
}
