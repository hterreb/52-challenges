import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { eraseEverything, loadState } from '../../store'
import { db } from '../../store/db'
import { begin, check, day, goodWeeks, on, take, week } from './seed'

beforeEach(eraseEverything)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const button = (name: string | RegExp) => screen.findByRole('button', { name })
const press = async (name: string | RegExp) => fireEvent.click(await button(name))
const solid = () => [...document.querySelectorAll('.ui-button--solid')].map((b) => b.textContent)
const balance = async () => (await loadState()).boons.reduce((sum, b) => sum + b.amount, 0)
const reviewed = async () => (await loadState()).weeks.filter((w) => w.reviewedOn).length
const rows = async () => (await loadState()).runWeeks.sort((a, b) => a.weekId.localeCompare(b.weekId))
const sees = (text: string | RegExp) => screen.findByText(text)

describe('weekly review', () => {
  it('says a full week earned a boon, and keeps going with one tap', async () => {
    const run = await begin()
    await check(run, ...week(1))
    on(8)
    render(<App />)
    await sees('Full week. You earned a boon.')
    await sees('First full week')
    expect(solid()).toEqual(['Keep going'])
    expect(document.querySelector('.rv-turn')).toBeTruthy()
    expect(screen.getByRole('button', { name: /boons\. Open boons/ }).textContent).toBe('2')
    await press('Keep going')
    await waitFor(async () => expect(await reviewed()).toBe(1))
    expect(await balance()).toBe(2)
  })

  it('offers the light version first after a short week, and takes nothing away', async () => {
    const run = await begin()
    await check(run, 1, 2, 3, 4)
    on(9)
    render(<App />)
    await sees('4 of 7 days this week.')
    await sees('Nothing is taken away.')
    expect(solid()).toEqual(['Try the light version'])
    await press('Try the light version')
    await waitFor(async () => expect((await rows()).at(-1)!.level).toBe('light'))
    expect(await balance()).toBe(1)
  })

  it('offers day 7 until noon before the week is closed', async () => {
    const run = await begin()
    await check(run, ...week(1, 6))
    on(8, '09:00')
    render(<App />)
    await sees('Day 7 is still open')
    await press('I did it')
    await sees('Full week. You earned a boon.')
    expect((await loadState()).checkIns.map((c) => c.date)).toContain(day(7))
  })

  it('does not offer day 7 after noon', async () => {
    const run = await begin()
    await check(run, ...week(1, 6))
    on(8, '12:00')
    render(<App />)
    await button('Keep going')
    expect(screen.queryByText('Day 7 is still open')).toBeNull()
  })

  it('goes card by card, saves only at the end, and shows again if left half-way', async () => {
    const walk = await begin()
    await goodWeeks([walk], 1, 4)
    on(29)
    const read = await take('read')
    await check(walk, ...week(5))
    await check(read, ...week(5, 3))
    on(36)
    const first = render(<App />)
    await sees('Card 1 of 2')
    await press('Keep going')
    await sees('Card 2 of 2')
    expect(await reviewed()).toBe(4)
    first.unmount()

    render(<App />)
    await sees('Card 1 of 2')
    await press('Keep going')
    await sees('Card 2 of 2')
    await press('Finish and get a new card')
    expect(await reviewed()).toBe(4)
    await press('Close the week')
    await waitFor(async () => expect(await reviewed()).toBe(5))
    const state = await loadState()
    expect(state.runs.filter((r) => r.state === 'finished')).toHaveLength(1)
  })

  it('says the card is steady and offers to add one when the slot opens', async () => {
    const run = await begin()
    await goodWeeks([run], 1, 3)
    await check(run, ...week(4))
    on(29)
    render(<App />)
    await sees('This one’s steady. You can add a second card.')
    await press('Keep going')
    await press('Add a card')
    await screen.findByRole('dialog', { name: 'Add a card' })
  })

  it('says when four boons are held', async () => {
    const run = await begin()
    await goodWeeks([run], 1, 3)
    await check(run, ...week(4))
    on(29)
    render(<App />)
    await sees('You’re holding four, the most you can. Use one whenever you like.')
  })

  it('asks the habit question after ten good weeks, and keeps only from 3 upwards', async () => {
    const run = await begin()
    await goodWeeks([run], 1, 9)
    await check(run, ...week(10))
    on(71)
    render(<App />)
    await sees('“I do this without having to remember.”')
    expect(screen.queryByRole('button', { name: 'Keep going' })).toBeNull()
    fireEvent.click(screen.getByRole('radio', { name: '2' }))
    expect(screen.queryByRole('button', { name: 'Keep it as a habit' })).toBeNull()
    expect(solid()).toEqual(['Give it more time'])
    fireEvent.click(screen.getByRole('radio', { name: '3' }))
    expect(solid()).toEqual(['Keep it as a habit'])
    await press('Keep it as a habit')
    await waitFor(async () => expect((await loadState()).runs[0]!.state).toBe('kept'))
  })

  it('offers gratitude once a week first, after its first good week', async () => {
    const run = await begin('gratitude')
    await check(run, ...week(1))
    on(8)
    render(<App />)
    await press('Make it lighter or harder')
    expect(screen.getAllByRole('radio')[0]).toBe(screen.getByRole('radio', { name: 'Once a week' }))
    await sees(/once a week worked better than three times a week/)
    fireEvent.click(screen.getByRole('radio', { name: 'Once a week' }))
    await press('Keep going with this')
    await waitFor(async () => expect((await rows()).at(-1)!.amount).toEqual({ text: 'Three good things', activeDays: 1 }))
  })

  it('gives a clear sentence when an own amount is refused', async () => {
    const run = await begin()
    await check(run, ...week(1))
    on(8)
    render(<App />)
    await press('Make it lighter or harder')
    fireEvent.click(screen.getByRole('radio', { name: 'Your own' }))
    fireEvent.change(screen.getByLabelText('What will you do?'), { target: { value: 'Burn 500 calories' } })
    await press('Keep going with this')
    await sees(/We can’t save calorie or weight goals/)
    expect(await reviewed()).toBe(0)
  })

  it('does not claim success when the phone cannot save', async () => {
    const run = await begin()
    await check(run, ...week(1))
    on(8)
    render(<App />)
    await button('Keep going')
    vi.spyOn(db.Table.prototype, 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    await press('Keep going')
    await waitFor(async () => expect(await reviewed()).toBe(0))
    expect(screen.queryByText('Week closed.')).toBeNull()
  })
})
