import { useNav } from '../../nav'
import { useToday } from '../../store'
import { Button, Sheet } from '../../ui'
import { useActions } from './actions'
import { t, tr } from '../../i18n'
import './today.css'

function Option({ label, hint, onClick }: { label: string; hint: string; onClick: () => void }) {
  return (
    <button type="button" className="td-option" onClick={onClick}>
      <b>{label}</b>
      <small>{hint}</small>
    </button>
  )
}

/** “Not today” (D36). Opening it saves nothing, and “Back” changes nothing. */
export function NotTodaySheet({ runId }: { runId: string }) {
  const { replace, close, toast } = useNav()
  const { run } = useActions()
  const card = useToday()?.cards.find((c) => c.runId === runId)

  const lighter = async () => {
    if (await run({ type: 'changeLevel', runId, level: 'light' }, t('Light version it is.'))) close()
  }
  const leave = () => {
    toast(t('Today stays open.'))
    close()
  }

  return (
    <Sheet title={t('Not today')} onClose={close}>
      <p>{t('That’s fine. What would help?')}</p>
      {card && card.level !== 'light' && card.nextLevel !== 'light' && (
        <Option
          label={t('Go lighter')}
          hint={`${tr(card.challenge.light.text)}.${card.lightCostsBoon ? ' ' + t('This week then earns no boon.') : ''}`}
          onClick={() => void lighter()}
        />
      )}
      <Option label={t('Pause')} hint={t('A holiday, illness or a hard time.')} onClick={() => replace('boons')} />
      <Option label={t('Leave it')} hint={t('Today stays open. You can still fill it in.')} onClick={leave} />
      <div className="ui-grow" />
      <Button variant="quiet" onClick={close}>
        {t('Back')}
      </Button>
    </Sheet>
  )
}
