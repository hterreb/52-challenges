import { useNav } from '../../nav'
import { useToday } from '../../store'
import { Button, Sheet } from '../../ui'
import { useActions } from './actions'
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
  const { open, close, toast } = useNav()
  const { run } = useActions()
  const card = useToday()?.cards.find((c) => c.runId === runId)

  const lighter = async () => {
    if (await run({ type: 'changeLevel', runId, level: 'light' }, 'Light version it is.')) close()
  }
  const pause = () => {
    // Closing goes through the history, so the next sheet waits for it.
    addEventListener('popstate', () => open('boons'), { once: true })
    close()
  }
  const leave = () => {
    toast('Today stays open.')
    close()
  }

  return (
    <Sheet title="Not today" onClose={close}>
      <p>That’s fine. What would help?</p>
      {card && card.level !== 'light' && card.nextLevel !== 'light' && (
        <Option
          label="Go lighter"
          hint={`${card.challenge.light.text}.${card.lightNow ? ' This week then earns no boon.' : ''}`}
          onClick={() => void lighter()}
        />
      )}
      <Option label="Pause" hint="A holiday, illness or a hard time." onClick={pause} />
      <Option label="Leave it" hint="Today stays open. You can still fill it in." onClick={leave} />
      <div className="ui-grow" />
      <Button variant="quiet" onClick={close}>
        Back
      </Button>
    </Sheet>
  )
}
