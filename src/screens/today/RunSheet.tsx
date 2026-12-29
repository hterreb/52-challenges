import { useState } from 'react'
import type { CardView, Level, LocalDate, OwnAmount } from '../../domain/types'
import { safetyChecks } from '../../domain/safety'
import { mondayOf } from '../../domain/engine/dates'
import { useNav } from '../../nav'
import { countSwap } from '../../net'
import { useToday } from '../../store'
import { Button, Card, ChoiceGroup, ChoiceRow, Field, Notice, NumberStepper, Sheet } from '../../ui'
import { detailKind } from '../cards/text'
import { useActions } from './actions'
import { DetailForm } from './DetailForm'
import { longDate, noteText } from './format'
import { saveTimer } from './local'
import { cueText, t, tn, tr, type Text } from '../../i18n'
import './today.css'

const LEVELS: Record<Level, Text> = { light: 'Light', standard: 'Standard', own: 'My own' }

function Amounts({ card }: { card: CardView }) {
  const { run } = useActions()
  const { challenge, runId } = card
  const { checkType, standard } = challenge
  const counted = checkType === 'atLeast' || checkType === 'atMost' || checkType === 'timer'
  const unit = checkType === 'timer' ? 'minutes' : (card.nextAmount.unit ?? standard.unit)
  const [level, setLevel] = useState<Level>(card.nextLevel)
  const [text, setText] = useState(card.nextLevel === 'own' ? card.nextAmount.text : '')
  const [target, setTarget] = useState(card.nextAmount.target ?? standard.target ?? 0)

  // A goal of 0 means something only for 'stay under'.
  const { activeDays } = card.lightNow ? card.amount : card.nextAmount
  const lightDays = activeDays === challenge.thenDays ? activeDays : challenge.light.activeDays
  const own: OwnAmount = { text: text.trim(), ...(counted && (target > 0 || checkType === 'atMost') && { target, unit }) }
  const save = () =>
    run({ type: 'changeLevel', runId, level, ...(level === 'own' && { ownAmount: own }) }, t('Saved.'))
  const choice = (value: Level, hint: string) => (
    <ChoiceRow name="level" label={t(LEVELS[value])} hint={hint} checked={level === value} onChange={() => setLevel(value)} />
  )

  return (
    <section className="ui-stackv" aria-label={t('Amount')}>
      <h3>{t('How much')}</h3>
      <p>
        {t('Now: {level}, {amount}.', { level: t(LEVELS[card.level]), amount: tr(card.amount.text) })}
        {card.nextLevel !== card.level && ` ${t('From next week: {level}, {amount}.', { level: t(LEVELS[card.nextLevel]), amount: tr(card.nextAmount.text) })}`}
      </p>
      {card.nextLevel !== 'light' && (
        <>
          <Button variant="outline" onClick={() => run({ type: 'changeLevel', runId, level: 'light' }, t('Light version it is.'))}>
            {t('Switch to the light version')}
          </Button>
          <p className="ui-quiet">
            {tn(lightDays, 'Light is “{text}”, {n} day a week.', 'Light is “{text}”, {n} days a week.', { text: tr(challenge.light.text) })}{' '}
            {!card.lightNow
              ? t('It starts next week.')
              : card.lightCostsBoon
                ? t('It starts now and the days you’ve done stay. This week can still be a good week, but it earns no boon.')
                : t('It counts from this Monday and costs no boon.')}
          </p>
        </>
      )}
      <ChoiceGroup legend={t('From next week')}>
        {choice('standard', tr(standard.text))}
        {choice('light', tr(challenge.light.text))}
        {choice('own', t('Your own amount, on the same days'))}
      </ChoiceGroup>
      {level === 'own' && (
        <>
          <Field label={t('Your amount, in words')} value={text} onChange={(e) => setText(e.target.value)} />
          {counted && <NumberStepper label={t('Your number')} unit={unit && tr(unit)} value={target} onChange={setTarget} />}
        </>
      )}
      <Button onClick={save} disabled={level === 'own' && !own.text}>
        {t('Save the amount')}
      </Button>
    </section>
  )
}

function CueForm({ card }: { card: CardView }) {
  const { run } = useActions()
  const [text, setText] = useState(card.cue ? cueText(card.cue.text) : '')
  const [time, setTime] = useState(card.cue?.time ?? '')
  const save = () => {
    // A time needs words to go with it.
    const words = text.trim() || (time && `At ${time}`)
    run({ type: 'changeCue', runId: card.runId, cue: words ? { text: words, ...(time && { time }) } : undefined }, t('Saved.'))
  }
  return (
    <section className="ui-stackv" aria-label={t('Cue')}>
      <h3>{t('When you’ll do it')}</h3>
      <Field label={t('I’ll do it after…')} value={text} onChange={(e) => setText(e.target.value)} />
      <Field label={t('Reminder time')} type="time" value={time} onChange={(e) => setTime(e.target.value)} />
      <Button variant="outline" onClick={save}>
        {t('Save the cue')}
      </Button>
    </section>
  )
}

function Journal({ card, today }: { card: CardView; today: LocalDate }) {
  if (!card.journal.length) return null
  return (
    <section className="ui-stackv" aria-label={t('Your notes')}>
      <h3>{t('Your notes')}</h3>
      <ul className="td-journal">
        {card.journal.map((entry) => (
          <li key={entry.date}>
            <b>{entry.date === today ? t('Today') : longDate(entry.date)}</b>
            {entry.person && <span>{t('With {person}', { person: entry.person })}</span>}
            {entry.text && <span className="td-written">{noteText(entry.text)}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Everything about one running card. */
export function RunSheet({ runId }: { runId?: string }) {
  const { close, open, replace, toast } = useNav()
  const { run } = useActions()
  const today = useToday()
  const [stopping, setStopping] = useState(false)
  const card = today?.cards.find((c) => c.runId === runId)

  /** Until the first check-in, its week can still get another card (D23). */
  const swap = async () => {
    if (!(await run({ type: 'swapWeek', week: mondayOf(today!.date) }, t('Here’s another card.')))) return
    void countSwap(card!.challenge.id).catch(() => {})
    close()
  }
  const stop = async () => {
    if (!(await run({ type: 'stopRun', runId: runId! }))) return
    saveTimer(runId!, undefined)
    toast(t('Card stopped.'))
    close()
  }

  return (
    <Sheet title={t('Card details')} onClose={close}>
      {today && !card && <p>{t('That card isn’t running any more.')}</p>}
      {today && card && (
        <>
          <Card card={card} />
          {card.leaving && <p>{t('This is its last week.')}</p>}
          {card.outing && (
            <Button variant="outline" onClick={() => open('outing', card.runId)}>
              {t('Add to calendar')}
            </Button>
          )}
          {card.canSwap && (
            <Button variant="outline" onClick={swap}>
              {t('Swap for another card')}
            </Button>
          )}
          {card.canSwapForBoon && (
            <Button variant="outline" onClick={() => replace('swap', card.runId)}>
              {t('Swap for 1 boon')}
            </Button>
          )}
          {card.canUndo && (
            <Button variant="outline" onClick={() => run({ type: 'undoCheckIn', runId: card.runId, date: today.date }, t('Undone.'))}>
              {t('Undo today’s check-in')}
            </Button>
          )}
          <Journal card={card} today={today.date} />
          <Amounts key={`${card.nextLevel}:${card.nextAmount.text}`} card={card} />
          {/* A card that lasts all day has no “after what” (D39). */}
          {!card.challenge.evening && <CueForm card={card} />}
          {detailKind(card.challenge) && <DetailForm key={card.runId} card={card} kind={detailKind(card.challenge)!} />}
          {card.challenge.safety === 'smoking' && <p className="ui-quiet">{tr(safetyChecks.smoking.limits[0]!)}</p>}
          {stopping ? (
            <Notice
              title={t('Stop this card?')}
              actions={
                <>
                  <Button variant="outline" onClick={stop}>
                    {t('Stop it')}
                  </Button>
                  <Button variant="outline" onClick={() => setStopping(false)}>
                    {t('Keep it')}
                  </Button>
                </>
              }
            >
              {t('It leaves your week. Your good weeks stay in your year.')}
            </Notice>
          ) : (
            <Button variant="quiet" onClick={() => setStopping(true)}>
              {t('Stop this card')}
            </Button>
          )}
        </>
      )}
    </Sheet>
  )
}
