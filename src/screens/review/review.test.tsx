import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { engine } from '../../domain/engine'
import { eraseEverything, loadState, now } from '../../store'
import { db } from '../../store/db'
import { begin, check, day, goodWeeks, ok, on, take, week } from './seed'

beforeEach(eraseEverything)
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const button = (name: string | RegExp) => screen.findByRole('button', { name })
const press = async (name: string | RegExp) => fireEvent.click(await button(name))
const solid = () => [...document.querySelectorAll('dialog .ui-button--solid')].map((b) => b.textContent)
const balance = async () => (await loadState()).boons.reduce((sum, b) => sum + b.amount, 0)
const reviewed = async () => (await loadState()).weeks.filter((w) => w.reviewedOn).length
const sees = (text: string | RegExp) => screen.findByText(text)

/** Opens the review from Today. */
async function look() {
  const { unmount } = render(<App />)
  // Open days of this week come first on Today: one notice at a time.
  await screen.findByRole('button', { name: /^(Look back|Leave (it|them))$/ })
  const leave = screen.queryByRole('button', { name: /^Leave/ })
  if (leave) fireEvent.click(leave)
  await press('Look back')
  await screen.findByRole('dialog')
  return unmount
}
const inside = () => within(screen.getByRole('dialog'))
const choose = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('radio', { name }))

describe('weekly review', () => {
  it('says a full week earned a boon, and keeps going with one tap', async () => {
    const run = await begin()
    await check(run, ...week(1))
    on(8)
    await look()
    await sees('All 7 days done. A boon is yours when you finish here.')
    await sees('First full week')
    expect(solid()).toEqual(['Keep going'])
    expect(document.querySelector('.rv-turn')).toBeTruthy()
    expect(inside().getByRole('button', { name: /boons\. Open boons and badges/ }).textContent).toBe('2')
    await press('Keep going')
    await waitFor(async () => expect(await reviewed()).toBe(1))
    expect(await balance()).toBe(2)
    // Said in a small window, and not on Today (D83).
    const popup = await screen.findByRole('dialog', { name: 'That was a good week' })
    within(popup).getByText('You earned a boon.')
    within(popup).getByText('Three more good weeks with Go for a walk, and you can add another card.')
    fireEvent.click(within(popup).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('offers the light version first after a short week, and takes nothing away', async () => {
    const run = await begin()
    await check(run, 1, 2, 3, 4)
    on(8)
    await look()
    await sees('4 of 7 days done.')
    await sees('Nothing is taken away.')
    expect(solid()).toEqual(['Go lighter'])
    await press('Go lighter')
    // Nothing is checked in yet this week, so the light version counts from this Monday (D52).
    await waitFor(async () => expect((await loadState()).runs[0]!.level).toBe('light'))
    // No small window after a week that was not finished.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(engine.todayView(await loadState(), now()).cards[0]!.level).toBe('light')
    expect(await balance()).toBe(1)
  })

  it('fills in a day that is still open, and the result follows (D47)', async () => {
    const run = await begin()
    await check(run, ...week(1, 6))
    on(9)
    await look()
    await sees('6 of 7 days done.')
    fireEvent.click(await inside().findByRole('button', { name: 'I did it' }))
    await sees('All 7 days done. A boon is yours when you finish here.')
    expect((await loadState()).checkIns.map((c) => c.date)).toContain(day(7))
  })

  it('covers a day with a boon, and the week counts', async () => {
    const run = await begin()
    await check(run, ...week(1, 6))
    on(9)
    await look()
    fireEvent.click(await inside().findByRole('button', { name: 'Use a boon' }))
    await sees('Week covered. It counts.')
    expect(await balance()).toBe(0)
  })

  it('counts a paused week that reached its goal, and says why it earns no boon (D28)', async () => {
    const run = await begin('eat-with-someone', { level: 'light' })
    await check(run, 1, 2, 3, 4, 5)
    await ok({ type: 'startPause', kind: 'health', from: day(7), backOn: day(8) })
    on(8)
    await look()
    // Saturday was not paused, so it can still be a day off.
    await sees('Fill it in and the week counts.')
    await press('Yes, a day off')
    await screen.findByRole('dialog', { name: 'Week covered' })
    await sees('5 active days and 2 days off. It counts. A week with a paused day earns no boon.')
    await press('Keep going')
    // No boon is promised in the small window either.
    within(await screen.findByRole('dialog', { name: 'That was a good week' })).getByText('It counts.')
    expect(await balance()).toBe(1)
  })

  it('asks about open days off before the result, and one tap fills them (D50)', async () => {
    const run = await begin('one-thing', { level: 'light' })
    await check(run, ...week(1, 5))
    on(8)
    await look()
    await screen.findByRole('dialog', { name: 'Last week' })
    await sees('5 active days done. Saturday and Sunday are open.')
    await sees('Were those days off?')
    expect(solid()).toEqual([])
    await press('Yes, days off')
    await sees('5 active days and 2 days off. A boon is yours when you finish here.')
  })

  it('lets those days be chosen one by one', async () => {
    const run = await begin('one-thing', { level: 'light' })
    await check(run, ...week(1, 5))
    on(8)
    await look()
    await press('Choose day by day')
    await sees('5 active days done. The other days are open.')
    await inside().findByRole('button', { name: 'Saturday' })
  })

  it('leaves them open and asks what comes next, with the light version for a short week', async () => {
    // A standard version with days off is a workout (D60).
    const run = await begin('strength')
    await check(run, ...week(1, 4))
    on(8)
    await look()
    await press('Leave them open')
    await sees('What’s next?')
    expect(await reviewed()).toBe(0)
    // They were asked about already.
    expect(inside().queryByRole('button', { name: 'Saturday' })).toBeNull()
    await press('Go lighter')
    await waitFor(async () => expect(await reviewed()).toBe(1))
    expect((await loadState()).runs[0]!.level).toBe('light')
    expect((await loadState()).runs[0]!.state).toBe('active')
    expect(await balance()).toBe(1)
  })

  it('answers every open week at once, with one decision for each card (D27)', async () => {
    const run = await begin()
    await check(run, ...week(1), 8)
    on(25)
    await look()
    await screen.findByRole('dialog', { name: 'Good to have you back' })
    await sees('Three weeks to look back on, for Go for a walk.')
    const rows = inside().getAllByRole('listitem')
    expect(rows.map((li) => li.textContent!.replace(/\s*–\s*/, '–'))).toEqual([
      '4–10 JanuaryFull week, one boon', '11–17 January1 of 7 days', '18–24 JanuaryEmpty: nothing checked in',
    ])
    expect(rows.map((li) => li.querySelectorAll('.ui-pip').length)).toEqual([7, 7, 7])
    // An empty week never suggests the light version.
    expect(solid()).toEqual(['Done'])
    expect((screen.getByRole('radio', { name: 'Keep going' }) as HTMLInputElement).checked).toBe(true)
    await press('Done')
    within(await screen.findByRole('dialog', { name: 'That was a good week' })).getByText('You earned a boon.')
    await press('Close')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(await reviewed()).toBe(3)
    expect(await balance()).toBe(2)
    await button('Done for today')
  })

  it('tells empty weeks in a row as one, and says the welcome once', async () => {
    const run = await begin()
    await check(run, 1, 2)
    on(37)
    await check(run, 36, 37)
    on(44)
    await look()
    await screen.findByRole('dialog', { name: 'Good to have you back' })
    expect(inside().getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      '4–10 January2 of 7 days', '11 January – 7 FebruaryEmpty: nothing checked in', '8–14 February2 of 7 days',
    ])
    await sees('Comeback')
    expect(inside().getAllByText(/Good to have you back/)).toHaveLength(1)
  })

  it('shows the result of a card that was stopped, and asks nothing about it (D29)', async () => {
    const run = await begin()
    await check(run, 1, 2)
    await ok({ type: 'stopRun', runId: run })
    on(8)
    await look()
    await sees('2 of 7 days done.')
    expect(screen.queryByRole('button', { name: 'Keep going' })).toBeNull()
    await press('Close the week')
    await waitFor(async () => expect(await reviewed()).toBe(1))
  })

  it('says so when there is nothing to look back on', async () => {
    const run = await begin()
    await check(run, ...week(1))
    on(8)
    await look()
    await ok({ type: 'reviewWeek', weeks: [day(1)], decisions: [{ runId: run, next: 'keepGoing' }] })
    await sees('There’s nothing to look back on right now.')
  })

  it('goes card by card, saves only at the end, and shows again if left half-way', async () => {
    const walk = await begin()
    await goodWeeks([walk], 1, 4)
    on(29)
    const read = await take('read')
    await check(walk, ...week(5))
    await check(read, ...week(5, 3))
    on(36)
    const leave = await look()
    await sees('Card 1 of 2')
    await choose('Keep going')
    await press('Keep going')
    await sees('Card 2 of 2')
    expect(await reviewed()).toBe(4)
    leave()

    await look()
    await sees('Card 1 of 2')
    await choose('Keep going')
    await press('Keep going')
    await sees('Card 2 of 2')
    await choose(/^Finish it/)
    await press('Finish it')
    expect(await reviewed()).toBe(4)
    await press('Close the week')
    await waitFor(async () => expect(await reviewed()).toBe(5))
    const state = await loadState()
    expect(state.runs.filter((r) => r.state === 'finished')).toHaveLength(1)
  })

  describe('next week’s card', () => {
    /** Walk is steady after its fourth week, and this card is planned for the week after. */
    const steady = async (challengeId: string) => {
      const run = await begin()
      await goodWeeks([run], 1, 3)
      await ok({ type: 'planCard', week: day(36), challengeId })
      await check(run, ...week(4))
      await ok({ type: 'planCard', week: day(29), challengeId })
      await look()
      // The offer is on the card’s own page (s-review-slot).
      await sees('Go for a walk is steady.')
      await sees('There’s room for a second card')
      return run
    }
    const plan = async (n: number) => (await loadState()).plan.find((w) => w.id === day(n))!

    it('joins only if the person adds it (D26)', async () => {
      await steady('lib:read')
      expect((screen.getByRole('radio', { name: /^Not yet/ }) as HTMLInputElement).checked).toBe(true)
      await choose(/^Add next week’s card/)
      await press('Done')
      await waitFor(async () => expect(await plan(29)).toMatchObject({ challengeId: 'lib:read', joins: true }))
      on(29)
      expect((await loadState()).runs.map((r) => r.challengeId).sort()).toEqual(['lib:read', 'lib:walk'])
    })

    it('moves on after “Not yet” (D54)', async () => {
      await steady('lib:read')
      await press('Done')
      await waitFor(async () => expect(await reviewed()).toBe(4))
      on(29)
      expect((await loadState()).runs.map((r) => r.challengeId)).toEqual(['lib:walk'])
      expect((await loadState()).plan.some((w) => w.challengeId === 'lib:read' && w.id > day(29))).toBe(true)
    })

    it('has its safety question answered before it can be added (D24)', async () => {
      await steady('lib:alcohol')
      await choose(/^Add next week’s card/)
      await press('Done')
      await sees('Next week: No alcohol')
      await press('None of these. I know the risk')
      await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
      expect(await reviewed()).toBe(3)
      await press('Done')
      await waitFor(async () => expect(await plan(29)).toMatchObject({ challengeId: 'lib:alcohol', joins: true, cleared: true }))
    })

    it('says before the button which card makes room, but not if this one is finished (D25)', async () => {
      const run = await begin()
      await check(run, ...week(1, 6))
      const next = engine.allChallenges(await loadState()).find((c) => c.id === 'lib:read')!
      await check(run, 7)
      await ok({ type: 'planCard', week: day(8), challengeId: next.id })
      await look()
      await sees(new RegExp(`^${next.title} waits until Monday`))
      await sees('Next week’s card takes over')
      await sees('Go for a walk carries on and takes its place next week.')
      await choose(/^Finish it/)
      expect(screen.queryByText(/carries on and takes/)).toBeNull()
      await press('Finish it')
      await waitFor(async () => expect(await reviewed()).toBe(1))
      on(8)
      expect((await loadState()).runs.filter((r) => r.state === 'active').map((r) => r.challengeId)).toEqual([next.id])
    })
  })

  it('says when four boons are held', async () => {
    const run = await begin()
    await goodWeeks([run], 1, 3)
    await check(run, ...week(4))
    on(29)
    await look()
    await sees('You’re holding four, the most you can. Use one whenever you like.')
  })

  it('asks the habit question after ten good weeks, and keeps only from 3 upwards', async () => {
    const run = await begin()
    await goodWeeks([run], 1, 9)
    await check(run, ...week(10))
    on(71)
    await look()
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

  it('says the 28 smoke-free days once they are there (D31)', async () => {
    const run = await begin('smoking')
    await goodWeeks([run], 1, 3)
    await check(run, ...week(4))
    on(29)
    await look()
    await screen.findByRole('dialog', { name: '28 days' })
    await sees('Four good weeks in a row: 28 days smoke-free.')
    await sees('The NHS says this makes stopping for good five times more likely.')
    // The fourth week makes the card steady too.
    await sees('This one’s steady. You can add a second card.')
    expect(solid()).toEqual(['Keep going'])
    await press('Keep going')
    // The open slot is offered before the week closes (D26).
    await press('Close the week')
    await waitFor(async () => expect(await reviewed()).toBe(4))
  })

  it('asks nothing about gratitude after its first good week: it is once a week by itself', async () => {
    const run = await begin('gratitude')
    await check(run, ...week(1))
    on(8)
    await look()
    await choose('Make it lighter or harder')
    await press('Make it lighter or harder')
    expect(screen.queryByRole('radio', { name: 'Once a week' })).toBeNull()
    await sees('Three good things, 1 day a week')
    // The days of a card cannot be changed here (D30).
    fireEvent.click(screen.getByRole('radio', { name: 'Your own' }))
    expect(screen.queryByText('Active days a week')).toBeNull()
    await press('Keep going with this')
    await waitFor(async () => expect((await loadState()).runs[0]!.ownAmount).toEqual({ text: 'Three good things' }))
  })

  it('gives a clear sentence when an own amount is refused', async () => {
    const run = await begin()
    await check(run, ...week(1))
    on(8)
    await look()
    await choose('Make it lighter or harder')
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
    await look()
    await button('Keep going')
    vi.spyOn(db.Table.prototype, 'put').mockRejectedValue(new DOMException('full', 'QuotaExceededError'))
    await press('Keep going')
    await waitFor(async () => expect(await reviewed()).toBe(0))
    expect(screen.queryByText('Week closed.')).toBeNull()
  })
})
