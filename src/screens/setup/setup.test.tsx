import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { App } from '../../App'
import { addDays, localDate } from '../../domain/engine/dates'
import { createBackup, dispatch, eraseEverything, loadDevice, loadState, now } from '../../store'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)'
const SAFARI = `${IPHONE} Version/18.0 Mobile/15E148 Safari/604.1`
const CHROME = `${IPHONE} CriOS/130.0 Mobile/15E148 Safari/604.1`

const agent = (value: string) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(value)
const tap = async (name: string | RegExp) => fireEvent.click(await screen.findByRole('button', { name }))
const title = (name: string) => screen.findByRole('heading', { level: 1, name })

beforeEach(eraseEverything)
afterEach(() => void vi.restoreAllMocks())

it('reaches the first card in four screens, with the choices saved', async () => {
  render(<App />)
  await title('Are you 18 or over?')
  await tap('Yes, I’m 18 or over')
  await title('What should we leave out?')
  fireEvent.click(screen.getByRole('checkbox', { name: 'Alcohol' }))
  await tap('Next')
  await title('When do you want to start?')
  await tap('Show my first card')
  await title('Your card this week')

  const { settings } = await loadState()
  expect(settings).toMatchObject({ adult: true, hiddenTopics: ['alcohol'], startOn: localDate(now()) })
  expect(settings.country).toBeTruthy()
})

it('saves nothing for someone under 18', async () => {
  render(<App />)
  await tap('No, I’m under 18')
  await title('Thank you for looking')
  expect(screen.queryByRole('button')).toBeNull()
  const state = await loadState()
  expect(state.settings.updatedAt).toBe(0)
  expect(state.boons).toEqual([])
  expect(await loadDevice()).not.toHaveProperty('installSkipped')
})

it('starts on a later day within the next two weeks', async () => {
  render(<App />)
  await tap('Yes, I’m 18 or over')
  await tap('Next')
  fireEvent.click(await screen.findByRole('radio', { name: 'Another day' }))
  const days = screen.getByRole('group', { name: 'Which day?' }).querySelectorAll('input')
  expect(days).toHaveLength(13)
  fireEvent.click(days[12]!)
  await tap('Show my first card')
  await title('Your card this week')
  expect((await loadState()).settings.startOn).toBe(addDays(localDate(now()), 14))

  // The card is taken now, and the week waits for its day.
  await tap('Take this card')
  await title('Your first week')
  expect(screen.getByText(/It starts on .*nothing to check in/)).toBeTruthy()
})

it('offers iPhone Safari to install, says the data is not shared, and remembers “carry on”', async () => {
  agent(SAFARI)
  const first = render(<App />)
  await title('Add it to your Home Screen?')
  expect(screen.getByText(/works fully in Safari/)).toBeTruthy()
  expect(screen.getByText(/starts empty, because it doesn’t share data with Safari/)).toBeTruthy()
  expect(screen.getByText('Tap Share')).toBeTruthy()
  await tap('Carry on in Safari')
  await title('Are you 18 or over?')
  await waitFor(async () => expect((await loadDevice()).installSkipped).toBe(true))
  first.unmount()
  render(<App />)
  await title('Are you 18 or over?')
})

it('tells other iPhone browsers to open the page in Safari', async () => {
  agent(CHROME)
  render(<App />)
  await title('Add it to your Home Screen?')
  expect(screen.getByText(/open this page in Safari/)).toBeTruthy()
})

it('does not ask to install once set up', async () => {
  agent(SAFARI)
  await dispatch({ type: 'completeSetup', hiddenTopics: [], startOn: localDate(now()), country: 'GB' })
  render(<App />)
  await title('Your card this week')
})

it('shows an Install button when the browser offers it', async () => {
  const prompt = vi.fn(async () => {})
  render(<App />)
  await title('Are you 18 or over?')
  expect(screen.queryByRole('button', { name: 'Install the app' })).toBeNull()
  const offer = Object.assign(new Event('beforeinstallprompt'), { prompt, userChoice: Promise.resolve({ outcome: 'dismissed' }) })
  window.dispatchEvent(offer)
  await tap('Install the app')
  expect(prompt).toHaveBeenCalled()
})

it('loads a backup on a new phone, instead of the rest of set-up', async () => {
  await dispatch({ type: 'completeSetup', hiddenTopics: ['money'], startOn: localDate(now()), country: 'GB' })
  const { blob, filename } = await createBackup()
  await eraseEverything()
  render(<App />)
  await tap('Yes, I’m 18 or over')
  fireEvent.change(await screen.findByLabelText('Backup file'), { target: { files: [new File([blob], filename)] } })
  await tap('Replace with this backup')
  await title('Your card this week')
  expect((await loadState()).settings.hiddenTopics).toEqual(['money'])
})
