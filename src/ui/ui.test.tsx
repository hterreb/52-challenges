import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  BoonBalance, BoonRow, BottomBar, Button, Card, CardIcon, CardStrip, ChipGroup, ChoiceGroup, ChoiceRow, GoodWeekTrack, NumberStepper,
  ScalePicker, Sheet, Toast, ToggleRow, WeekChip, YearGrid,
} from './index'
import { library } from '../domain/library'
import type { Pip } from '../domain/types'
import { CARD_ICONS } from './cardIcons'
import { cardView } from './testCard'

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

const rest = Array<Pip>(5).fill('open')
const pips = (c: HTMLElement) => [...c.querySelectorAll('.ui-pips .ui-pip')]

describe('Card', () => {
  it('is read as one sentence and shows seven days, each in its state (D50)', () => {
    const states: Pip[] = ['done', 'rest', 'covered', 'paused', 'missed', 'today', 'open']
    const card = cardView({ pips: states })
    const { container } = render(<Card card={card} />)
    expect(screen.getByRole('img', { name: card.label })).toBeTruthy()
    expect(pips(container).map((p) => p.getAttribute('class'))).toEqual(states.map((s) => `ui-pip ui-pip--${s}`))
    // A rest day, a boon and a pause each have a shape of their own.
    const shapes = pips(container).slice(0, 4).map((p) => p.innerHTML)
    expect(new Set(shapes).size).toBe(4)
    expect(screen.getByText('Today')).toBeTruthy()
    expect(screen.getByText('After lunch')).toBeTruthy()
    expect(screen.getAllByText('3')).toHaveLength(2) // both corners
  })

  it.each([
    ['20 minutes', 7, false, '20 minutes, every day'],
    ['30 minutes', 4, true, '30 minutes, 4 workouts, 3 rest days'],
    ['Pick a date', 1, false, 'Pick a date, 1 active day, 6 days off'],
    // The title says it: “No alcohol”.
    ['None', 7, false, 'Every day'],
    // Never the same number or rhythm twice.
    ['Once a day', 7, false, 'Once a day'],
    ['Every evening', 7, false, 'Every evening'],
    ['One a day', 5, false, 'One a day, 5 active days, 2 days off'],
    ['Four evenings', 4, false, 'Four evenings, 3 days off'],
    ['Two this week', 2, false, 'Two this week, 5 days off'],
  ] as const)('writes “%s” under the title, on %i days (D50)', (text, needed, workout, goal) => {
    const card = cardView()
    const { container } = render(<Card card={{ ...card, needed, amount: { text, activeDays: needed }, challenge: { ...card.challenge, workout } }} />)
    expect(container.querySelector('.ui-card-goal')!.textContent).toBe(goal)
  })

  it('shows no “after what” line on a card that lasts all day (D39)', () => {
    const card = cardView()
    render(<Card card={{ ...card, challenge: { ...card.challenge, evening: true } }} />)
    expect(screen.queryByText('After lunch')).toBeNull()
  })

  it('stamps only the pip that was just filled', () => {
    const { container, rerender } = render(<Card card={cardView({ pips: ['done', 'today', ...rest] })} />)
    expect(container.querySelector('.ui-stamp')).toBeNull()
    rerender(<Card card={cardView({ pips: ['done', 'done', ...rest] })} />)
    expect(pips(container).map((p) => p.classList.contains('ui-stamp'))).toEqual([false, true, false, false, false, false, false])
  })

  it('stamps a rest day too', () => {
    const { container, rerender } = render(<Card card={cardView({ pips: ['done', 'today', ...rest] })} />)
    rerender(<Card card={cardView({ pips: ['done', 'rest', ...rest] })} />)
    expect(container.querySelectorAll('.ui-stamp')).toHaveLength(1)
  })

  it('does not stamp when another card takes its place', () => {
    const { container, rerender } = render(<Card card={cardView({ pips: ['today', 'open', ...rest] })} />)
    rerender(<Card card={cardView({ runId: 'b', pips: ['done', 'today', ...rest] })} />)
    expect(container.querySelector('.ui-stamp')).toBeNull()
  })

  it('shows the date a pause ends, and says it to screen readers', () => {
    const card = cardView()
    render(<Card card={card} paused={{ backOn: '2027-01-09' }} />)
    expect(screen.getByText('Back on Sat 9 Jan')).toBeTruthy()
    expect(screen.queryByText('Today')).toBeNull()
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe(`${card.label} Back on Sat 9 Jan.`)
  })

  it('shows Paused for a pause with no end date', () => {
    render(<Card card={cardView()} paused={{}} />)
    expect(screen.getByText('Paused')).toBeTruthy()
  })
})

describe('CardStrip', () => {
  const name = 'Done for today: Walk 20 minutes'

  it('has its own check', async () => {
    const onCheck = vi.fn()
    render(<CardStrip card={cardView()} onCheck={onCheck} />)
    const check = screen.getByRole('button', { name })
    expect(check.getAttribute('aria-pressed')).toBe('false')
    await userEvent.click(check)
    expect(onCheck).toHaveBeenCalledOnce()
  })

  it('stays usable when done, so it can be undone', () => {
    render(<CardStrip card={cardView({ doneToday: true })} onCheck={() => {}} />)
    const check = screen.getByRole<HTMLButtonElement>('button', { name })
    expect(check.getAttribute('aria-pressed')).toBe('true')
    expect(check.disabled).toBe(false)
  })

  it('shows the amount, unless the title says it', () => {
    const card = cardView()
    const { container, rerender } = render(<CardStrip card={card} />)
    expect(container.querySelector('.ui-card-goal')!.textContent).toBe('20 minutes')
    rerender(<CardStrip card={{ ...card, amount: { text: 'None', activeDays: 7 } }} />)
    expect(container.querySelector('.ui-card-goal')).toBeNull()
  })

  it('is off before the evening, and says when it opens', () => {
    render(<CardStrip card={cardView({ canCheckIn: false, opensAt: '18:00' })} onCheck={() => {}} />)
    expect(screen.getByRole<HTMLButtonElement>('button', { name }).disabled).toBe(true)
    expect(screen.getByText('From 18:00')).toBeTruthy()
  })
})

describe('marks', () => {
  it('describes the track and never goes past ten', () => {
    const { container } = render(<GoodWeekTrack goodWeeks={12} />)
    expect(screen.getByRole('img', { name: '10 of 10 good weeks. Kept at 10.' })).toBeTruthy()
    expect(container.querySelectorAll('.ui-mark--on')).toHaveLength(10)
  })

  it('shows held boons and room for more', () => {
    const { container } = render(<BoonRow balance={1} />)
    expect(screen.getByRole('img', { name: '1 of 4 boons' })).toBeTruthy()
    expect(container.querySelectorAll('.ui-seal-body')).toHaveLength(1)
    expect(container.querySelectorAll('.ui-seal-empty')).toHaveLength(3)
  })

  it('opens boons from the balance', async () => {
    const onClick = vi.fn()
    render(<BoonBalance balance={1} onClick={onClick} />)
    await userEvent.click(screen.getByRole('button', { name: '1 boon. Open boons and badges' }))
    expect(onClick).toHaveBeenCalledOnce()
  })

  it('fills week cards from week 5 and frames the K', () => {
    const chip = (n: number | 'K') => render(<WeekChip n={n} suit="mind" />).container.firstElementChild!
    expect(chip(4).classList.contains('ui-weekchip--solid')).toBe(false)
    expect(chip(5).classList.contains('ui-weekchip--solid')).toBe(true)
    expect(chip('K').querySelector('.ui-weekchip-frame')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Kept, Mind' })).toBeTruthy()
  })

  it('sums up the year in words and shows the key', () => {
    const card = { id: 'lib:walk', suit: 'body' as const, title: 'Walk' }
    const { container } = render(
      <YearGrid
        cells={[
          { week: '2027-01-04', state: 'full', challenge: card }, { week: '2027-01-11', state: 'paused' },
          { week: '2027-01-18', state: 'now', challenge: card }, { week: '2027-02-01', state: 'open' },
          { week: '2027-02-08', state: 'short', challenge: card }, { week: '2027-02-15', state: 'empty', challenge: card },
          { week: '2027-02-22', state: 'covered', challenge: card, others: ['mind', 'people'], kept: [{ id: 'lib:read', suit: 'mind', title: 'Read' }] },
          { week: '2027-03-01', state: 'full', light: true, challenge: card },
        ]}
      />,
    )
    expect(screen.getByRole('img', { name: 'Your year: 2 full, 1 covered, 2 not finished, 1 paused, this is week 3.' })).toBeTruthy()
    expect(screen.getAllByRole('listitem').map((li) => li.lastChild!.textContent)).toEqual([
      'Full week', 'Week covered', 'Light week', 'Not finished', 'Two or three cards', 'Habit kept', 'Paused', 'Review waiting', 'This week', 'Planned by you', 'Recommended', 'Nothing planned',
    ])
    // Each kind of week is drawn in its own way, not only in its own colour (D64).
    const parts = ['[clip-path]', '.ui-mini-strips', '.ui-mini-ribbon', '.ui-mini-art']
    const drawn = [...container.querySelectorAll('.ui-yearkey svg')].map((svg) => svg.getAttribute('class')!.replace(/ ui-suit.*/, '') + parts.map((p) => svg.querySelectorAll(p).length))
    expect(new Set(drawn).size).toBe(12)
    // A tick for every finished week, an X for every other one that is over (D70).
    const marks = (mark: string) => [...container.querySelectorAll('.ui-year .ui-mini')].flatMap((svg, i) => (svg.querySelector(mark) ? [i] : []))
    expect(marks('.ui-mini-tick')).toEqual([0, 6, 7])
    expect(marks('.ui-mini-x')).toEqual([4, 5])
    // A strip for each older card, the oldest at the top, and a K in the suit of the habit (D70).
    expect([...container.querySelectorAll('.ui-year .ui-mini-strips rect')].map((r) => r.getAttribute('class'))).toEqual(['ui-suit-people', 'ui-suit-mind'])
    expect(container.querySelector('.ui-year .ui-mini-ribbon')!.getAttribute('class')).toContain('ui-suit-mind')
    expect(marks('.ui-mini-ribbon')).toEqual([6])
    // Only the first year of a person has weeks before the start.
    const { container: first } = render(<YearGrid cells={[{ week: '2026-12-21', state: 'before' }, { week: '2026-12-28', state: 'now', challenge: card }]} />)
    expect([...first.querySelectorAll('.ui-yearkey li')].slice(-2).map((li) => li.textContent)).toEqual(['Nothing planned', 'Before you started'])
    // The month stands over its first week only.
    expect([...container.querySelectorAll('.ui-year-month')].map((m) => m.textContent)).toEqual(['Jan', '', '', 'Feb', '', '', '', 'Mar'])
  })

  it('has an icon for every card of the library, and the first letter on an own one (D64)', () => {
    expect(library.filter((c) => !CARD_ICONS[c.id.replace('lib:', '')]).map((c) => c.id)).toEqual([])
    expect(new Set(Object.values(CARD_ICONS)).size).toBe(library.length)
    const { container } = render(<CardIcon card={{ id: 'own:1', suit: 'mind', title: ' écrire' }} />)
    expect(container.querySelector('text')!.textContent).toBe('É')
  })
})

describe('controls', () => {
  it('does not submit forms by accident', () => {
    render(<Button>Go</Button>)
    expect(screen.getByRole<HTMLButtonElement>('button').type).toBe('button')
  })

  it('says what a tap has started, and takes no other tap meanwhile (D88)', () => {
    const { rerender } = render(<Button busy="Saving …">Save</Button>)
    const button = screen.getByRole<HTMLButtonElement>('button', { name: 'Saving …' })
    expect(button.disabled).toBe(true)
    expect(button.querySelector('.ui-ring')).not.toBeNull()
    expect(screen.getByRole('status').textContent).toBe('Saving …')
    rerender(<Button busy={false}>Save</Button>)
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Save' }).disabled).toBe(false)
    expect(screen.queryByRole('status')).toBeNull()
  })

  it('offers choices as a radio group, with hint and cost as the description', async () => {
    const onChange = vi.fn()
    render(
      <ChoiceGroup legend="Pause">
        <ChoiceRow name="p" label="Holiday pause" hint="Everything stops" cost="1 a week" onChange={onChange} />
      </ChoiceGroup>,
    )
    expect(screen.getByRole('group', { name: 'Pause' })).toBeTruthy()
    const radio = screen.getByRole('radio', { name: 'Holiday pause' })
    const description = radio.getAttribute('aria-describedby')!.split(' ').map((id) => document.getElementById(id)?.textContent)
    expect(description).toEqual(['Everything stops', '1 a week'])
    await userEvent.click(screen.getByText('Holiday pause'))
    expect(onChange).toHaveBeenCalledOnce()
  })

  it('says whether a topic is included or left out', async () => {
    function Row() {
      const [on, setOn] = useState(true)
      return <ToggleRow label="Alcohol" included={on} onChange={setOn} />
    }
    render(<Row />)
    expect(screen.getByText('Included')).toBeTruthy()
    await userEvent.click(screen.getByRole('checkbox', { name: 'Alcohol' }))
    expect(screen.getByText('Left out')).toBeTruthy()
  })

  it('picks one chip and one point on the scale', async () => {
    const chip = vi.fn()
    const scale = vi.fn()
    render(
      <>
        <ChipGroup legend="After" options={[{ value: 'lunch', label: 'Lunch' }]} onChange={chip} />
        <ScalePicker legend="Habit" max={7} onChange={scale} />
      </>,
    )
    await userEvent.click(screen.getByRole('radio', { name: 'Lunch' }))
    await userEvent.click(screen.getByRole('radio', { name: '7' }))
    expect(chip).toHaveBeenCalledWith('lunch')
    expect(scale).toHaveBeenCalledWith(7)
    expect(screen.getAllByRole('radio')).toHaveLength(8)
  })

  it('keeps the number within its limits, also when typed', async () => {
    const seen = vi.fn()
    function Stepper() {
      const [n, setN] = useState(5)
      return <NumberStepper label="Minutes" value={n} min={5} max={20} step={10} onChange={(v) => (seen(v), setN(v))} />
    }
    render(<Stepper />)
    const less = screen.getByRole<HTMLButtonElement>('button', { name: 'Less, Minutes' })
    const more = screen.getByRole('button', { name: 'More, Minutes' })
    const input = screen.getByRole<HTMLInputElement>('spinbutton')
    expect(less.disabled).toBe(true)
    await userEvent.click(more)
    await userEvent.click(more)
    expect(input.value).toBe('20')
    await userEvent.clear(input)
    await userEvent.type(input, '12')
    expect(seen).toHaveBeenLastCalledWith(12)
    await userEvent.type(input, '9')
    expect(seen.mock.calls.every(([v]) => v >= 5 && v <= 20)).toBe(true)
    await userEvent.tab()
    expect(input.value).toBe('12')
  })

  it('marks the open tab and switches', async () => {
    const onSelect = vi.fn()
    render(<BottomBar current="today" onSelect={onSelect} />)
    expect(screen.getByRole('button', { name: 'Today' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('button', { name: 'Year' }).getAttribute('aria-current')).toBeNull()
    await userEvent.click(screen.getByRole('button', { name: 'Year' }))
    expect(onSelect).toHaveBeenCalledWith('year')
  })
})

describe('Sheet', () => {
  function Opener() {
    const [open, setOpen] = useState(false)
    return (
      <>
        <button onClick={() => setOpen(true)}>Open</button>
        {open && (
          <Sheet title="Boons" onClose={() => setOpen(false)}>
            <input aria-label="From" />
          </Sheet>
        )}
      </>
    )
  }

  it.each(['the close button', 'Escape'])('takes the focus and gives it back on %s', async (how) => {
    render(<Opener />)
    const opener = screen.getByRole('button', { name: 'Open' })
    await userEvent.click(opener)
    expect(screen.getByRole('dialog', { name: 'Boons' })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Close' }))
    if (how === 'Escape') await userEvent.keyboard('{Escape}')
    else await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(opener)
  })
})

describe('Toast', () => {
  it('announces politely and clears after four seconds', () => {
    vi.useFakeTimers()
    const onDone = vi.fn()
    const { rerender } = render(<Toast onDone={onDone} />)
    const region = screen.getByRole('status')
    expect(region.getAttribute('aria-live')).toBe('polite')
    rerender(<Toast message="Done. 4 of 7." onDone={onDone} />)
    expect(region.textContent).toBe('Done. 4 of 7.')
    act(() => void vi.advanceTimersByTime(3999))
    expect(onDone).not.toHaveBeenCalled()
    act(() => void vi.advanceTimersByTime(1))
    expect(onDone).toHaveBeenCalledOnce()
  })
})
