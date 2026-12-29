/* Every component in its states, at /gallery.html on the dev server. Not part of the build. */
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { addDays } from '../domain/engine/dates'
import type { Pip, Suit, YearCell } from '../domain/types'
import { cardView } from './testCard'
import {
  Badge, BoonBalance, BoonRow, BottomBar, Button, Card, CardStrip, ChipGroup, ChoiceGroup, ChoiceRow, Field, GoodWeekTrack,
  Notice, NumberStepper, ScalePicker, Screen, Sheet, Stack, SUIT_NAMES, SuitIcon, TextArea, Toast, ToggleRow, WeekChip, YearGrid,
  type Tab,
} from './index'

const SUITS: Suit[] = ['body', 'without', 'mind', 'people']

const year: YearCell[] = Array.from({ length: 52 }, (_, i) => {
  const week = addDays('2027-01-04', i * 7)
  const card = (id: string, suit: Suit, title = '') => ({ id: `lib:${id}`, suit, title })
  if (i > 13) return { week, state: 'open', challenge: i % 9 ? card('read', 'mind') : card('no-such', 'people', 'Juggle'), chosen: i % 9 === 0 }
  if (i === 13) return { week, state: 'now', challenge: card('read', 'mind') }
  if (i === 7) return { week, state: 'paused' }
  if (i === 8) return { week, state: 'empty', challenge: card('invite', 'people') }
  if (i === 12) return { week, state: 'review', challenge: card('read', 'mind') }
  const challenge = i < 4 ? card('walk', 'body') : i < 10 ? card('alcohol', 'without') : card('read', 'mind')
  return { week, state: i === 5 ? 'short' : i === 2 || i === 11 ? 'covered' : 'full', challenge, light: i === 1 || i === 11, others: i === 3 || i === 5 ? ['mind'] : i > 8 ? ['body', 'without'] : [], kept: i === 6 || i === 11 ? [card('walk', 'body')] : [] }
})

function Gallery() {
  const [pips, setPips] = useState<Pip[]>(['done', 'done', 'done', 'today', 'open', 'open', 'open'])
  const [level, setLevel] = useState('standard')
  const [cue, setCue] = useState('work')
  const [included, setIncluded] = useState(true)
  const [score, setScore] = useState(4)
  const [minutes, setMinutes] = useState(20)
  const [sheet, setSheet] = useState(false)
  const [toast, setToast] = useState<string>()
  const [tab, setTab] = useState<Tab>('today')
  const walk = cardView({ pips })
  const meditate = cardView({ runId: 'b', suit: 'mind', title: 'Meditate', corner: 7, pips: ['done', 'done', 'done', 'done', 'open', 'open', 'open'], doneToday: true })
  const phone = cardView({ runId: 'c', suit: 'without', title: 'Phone-free first hour', corner: 3, pips: ['done', 'done', 'done', 'today', 'open', 'open', 'open'], canCheckIn: false, opensAt: '18:00' })
  return (
    <>
      <Screen title="Thursday" right={<BoonBalance balance={2} onClick={() => setToast('Done. 4 of 7.')} />}>
        <Card card={walk} />
        <GoodWeekTrack goodWeeks={2} />
        <Button onClick={() => setPips(['done', 'done', 'done', 'done', 'today', 'open', 'open'])}>Done for today</Button>
        <Button variant="outline">Make it lighter or harder</Button>
        <Button variant="quiet">Rest day</Button>
        <Button disabled>Disabled</Button>
        <Notice title="Yesterday is open" actions={<><Button variant="outline">I did it</Button><Button variant="outline">Use a boon</Button><Button variant="quiet">Leave it</Button></>}>
          Cover it with a boon, or leave it and carry on.
        </Notice>
        <h2>Stack</h2>
        <Stack>
          <CardStrip card={meditate} onCheck={() => {}} />
          <CardStrip card={phone} onCheck={() => {}} />
          <Card compact card={cardView({ runId: 'd', suit: 'people', title: 'One friend a day', corner: 2, cue: 'After work', pips: ['done', 'done', 'done', 'today', 'open', 'open', 'open'] })} />
        </Stack>
        <h2>Every day state, kept and paused</h2>
        <Card card={cardView({ suit: 'without', title: 'No alcohol', corner: 'K', pips: ['done', 'rest', 'covered', 'paused', 'missed', 'today', 'open'] })} />
        <Card compact card={cardView({ suit: 'mind', title: 'Make something', pips: ['done', 'rest', 'paused', 'paused', 'open', 'open', 'open'] })} paused={{ backOn: '2027-01-09' }} />
        <h2>Marks</h2>
        <BoonRow balance={2} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {SUITS.map((s) => <SuitIcon key={s} suit={s} label={SUIT_NAMES[s]} />)}
          {([1, 4, 5, 10, 'K'] as const).map((n) => <WeekChip key={n} n={n} suit="body" />)}
          {SUITS.map((s) => <WeekChip key={s} n={6} suit={s} />)}
        </div>
        <YearGrid cells={year} />
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {['First full week', 'Steady', 'Comeback', '13 weeks'].map((b) => <Badge key={b}>{b}</Badge>)}
        </div>
        <h2>Controls</h2>
        <ChoiceGroup legend="Amount">
          <ChoiceRow name="level" label="Standard" hint="A call or a proper chat" checked={level === 'standard'} onChange={() => setLevel('standard')} />
          <ChoiceRow name="level" label="Light" hint="A text" checked={level === 'light'} onChange={() => setLevel('light')} />
          <ChoiceRow name="level" label="Holiday pause" hint="Everything stops, up to 14 days" cost="1 a week" checked={level === 'pause'} onChange={() => setLevel('pause')} />
          <ChoiceRow name="level" label="Not possible now" disabled cost="1 boon" />
        </ChoiceGroup>
        <ToggleRow label="Alcohol" included={included} onChange={setIncluded} />
        <ToggleRow label="Smoking and vaping" included={false} onChange={() => {}} />
        <ChipGroup legend="I’ll do it after…" value={cue} onChange={setCue} options={['Breakfast', 'Lunch', 'Work', 'Dinner', 'Something else'].map((l) => ({ value: l.toLowerCase(), label: l }))} />
        <ScalePicker legend="“I do this without having to remember.”" max={5} value={score} onChange={setScore} lowLabel="Not at all" highLabel="Completely" />
        <ScalePicker legend="Active days a week" max={7} value={5} onChange={() => {}} />
        <NumberStepper label="Time" unit="minutes" value={minutes} onChange={setMinutes} step={5} max={600} />
        <Field label="What will you do, or go without?" defaultValue="Practise guitar" hint="Keep it short." />
        <TextArea label="Today’s note" placeholder="Three good things" />
        <Button variant="outline" onClick={() => setSheet(true)}>Open a sheet</Button>
      </Screen>
      <BottomBar current={tab} onSelect={setTab} />
      <Toast message={toast} onDone={() => setToast(undefined)} />
      {sheet && (
        <Sheet title="Boons and badges" onClose={() => setSheet(false)}>
          <BoonRow balance={2} />
          <p>You earn one for every full week, and can hold four.</p>
          <div className="ui-grow" />
          <Button>Pause for 1 boon</Button>
        </Sheet>
      )}
    </>
  )
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Gallery />
  </StrictMode>,
)
