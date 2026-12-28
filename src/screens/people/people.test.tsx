import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NavProvider, useNav } from '../../nav'
import { dispatch, eraseEverything, loadState } from '../../store'
import { OutingHint, OutingsSheet, PeopleSheet, PersonSuggestion } from '.'

/** Like App: the sheets that are open lie on top of each other. */
function Sheets() {
  const { sheets } = useNav()
  return sheets.map(({ name, param }, i) =>
    name === 'people' ? <PeopleSheet key={i} edit={param} /> : <OutingsSheet key={i} edit={param} />,
  )
}
function Start({ name }: { name: 'people' | 'outings' }) {
  const { open } = useNav()
  return <button onClick={() => open(name)}>start</button>
}
async function openSheet(name: 'people' | 'outings') {
  const user = userEvent.setup()
  render(
    <NavProvider>
      <Start name={name} />
      <Sheets />
    </NavProvider>,
  )
  await user.click(screen.getByText('start'))
  return user
}
const button = (name: string | RegExp) => screen.findByRole('button', { name })
const gone = (label: string) => waitFor(() => expect(screen.queryByLabelText(label)).toBeNull())

beforeEach(async () => {
  await eraseEverything()
})
afterEach(() => {
  vi.unstubAllGlobals()
  delete (window as { ContactsManager?: unknown }).ContactsManager
  delete (navigator as { contacts?: unknown }).contacts
  delete (navigator as { share?: unknown }).share
  delete (navigator as { canShare?: unknown }).canShare
})

describe('people', () => {
  it('adds, offers call and text with a cleaned number, edits and deletes', async () => {
    const user = await openSheet('people')
    await user.click(await button('Add a person'))
    await user.click(await button('Save'))
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Add a name first.')

    await user.type(screen.getByLabelText('Name'), 'Sam')
    await user.click(screen.getByRole('radio', { name: 'Relative' }))
    await user.type(screen.getByLabelText('Phone number (optional)'), '*#06#')
    await user.click(await button('Save'))
    expect(screen.getByRole('alert').textContent).toMatch(/Check the phone number/)
    expect((await loadState()).people).toEqual([])

    await user.clear(screen.getByLabelText('Phone number (optional)'))
    await user.type(screen.getByLabelText('Phone number (optional)'), '+44 (0)20 7946-0958')
    await user.click(await button('Save'))
    await gone('Name')

    await user.click(await button(/^Sam/))
    const item = screen.getByRole('listitem')
    expect(within(item).getByRole('link', { name: 'Call Sam' }).getAttribute('href')).toBe('tel:+442079460958')
    expect(within(item).getByRole('link', { name: 'Text Sam' }).getAttribute('href')).toBe('sms:+442079460958')

    await user.click(await button('Edit Sam'))
    await user.clear(await screen.findByLabelText('Phone number (optional)'))
    await user.click(await button('Save'))
    await gone('Name')
    expect(await screen.findByText(/choose Edit and add a phone number/)).toBeTruthy()
    expect(screen.queryByRole('link')).toBeNull()

    await user.click(await button('Edit Sam'))
    await user.click(await button('Delete'))
    expect((await loadState()).people).toHaveLength(1)
    await user.click(await button('Yes, delete'))
    await waitFor(async () => expect((await loadState()).people).toEqual([]))
    await gone('Name')
  })

  it('offers the contact picker only where there is one, and saves only what is picked', async () => {
    const user = await openSheet('people')
    await user.click(await button('Add a person'))
    await screen.findByLabelText('Name')
    expect(screen.queryByRole('button', { name: 'Pick from contacts' })).toBeNull()
    await user.click(screen.getAllByRole('button', { name: 'Close' }).at(-1)!)
    await gone('Name')

    const select = vi.fn().mockResolvedValue([{ name: ['Ana Diaz'], tel: ['0151 234', '999'] }])
    Object.assign(window, { ContactsManager: class {} })
    Object.defineProperty(navigator, 'contacts', { configurable: true, value: { select } })
    await user.click(await button('Add a person'))
    await user.click(await button('Pick from contacts'))
    expect(select).toHaveBeenCalledWith(['name', 'tel'], { multiple: false })
    await user.click(await button('Save'))
    await waitFor(async () => expect((await loadState()).people).toMatchObject([{ name: 'Ana Diaz', phone: '0151 234' }]))
  })

  it('suggests a person on a person check-in only, and hands the name back', async () => {
    await dispatch({ type: 'savePerson', person: { name: 'Ana', kind: 'friend', phone: '0151 234' } })
    const onPick = vi.fn()
    const view = render(
      <NavProvider>
        <PersonSuggestion challengeId="lib:friend" onPick={onPick} />
        <PersonSuggestion challengeId="lib:relative" onPick={onPick} />
        <PersonSuggestion challengeId="lib:walk" onPick={onPick} />
      </NavProvider>,
    )
    const user = userEvent.setup()
    await user.click(await button('Choose Ana'))
    expect(onPick).toHaveBeenCalledWith('Ana')
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['Choose Ana', 'Add a relative to get a suggestion'])
    expect(view.container.querySelector('a')!.getAttribute('href')).toBe('tel:0151234')
  })
})

describe('outings', () => {
  it('saves, shows, adds to the calendar by download, edits and deletes', async () => {
    let saved: Blob | undefined
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob) => ((saved = blob as Blob), 'blob:x'))
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const user = await openSheet('outings')

    await user.click(await button('Plan an outing'))
    await user.click(await button('Save'))
    expect((await screen.findByRole('alert')).textContent).toBe('Say what you’d like to do first.')
    await user.type(screen.getByLabelText('What'), 'Cinema')
    await user.clear(screen.getByLabelText('Date'))
    await user.click(await button('Save'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Choose a date.'))
    await user.type(screen.getByLabelText('Date'), '2099-01-09')
    await user.type(screen.getByLabelText('With whom (optional)'), 'Sam')
    await user.click(await button('Save'))
    await gone('What')

    const coming = await screen.findByRole('region', { name: 'Coming up' })
    expect(coming.textContent).toContain('January 2099')
    await user.click(await button('Add to calendar, Cinema'))
    expect(click).toHaveBeenCalled()
    expect(await saved!.text()).toContain('DTSTART;VALUE=DATE:20990109')
    expect(await screen.findByText(/Calendar file saved/)).toBeTruthy()

    await user.click(await button('Edit Cinema'))
    await user.clear(await screen.findByLabelText('Date'))
    await user.type(screen.getByLabelText('Date'), '2026-01-09')
    await user.click(await button('Save'))
    expect(await screen.findByRole('region', { name: 'Past' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Coming up' })).toBeNull()

    await gone('What')
    await user.click(await button('Edit Cinema'))
    await user.click(await button('Delete'))
    await user.click(await button('Yes, delete'))
    await waitFor(async () => expect((await loadState()).outings).toEqual([]))
    click.mockRestore()
  })

  it('uses the share sheet when it takes files, and downloads if sharing fails', async () => {
    await dispatch({ type: 'saveOuting', outing: { what: 'Cinema', date: '2099-01-09' } })
    const share = vi.fn().mockResolvedValue(undefined)
    Object.assign(navigator, { share, canShare: () => true })
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const user = await openSheet('outings')

    await user.click(await button('Add to calendar, Cinema'))
    expect(share.mock.calls[0]![0].files[0].name).toBe('outing-2099-01-09.ics')
    share.mockRejectedValueOnce(new DOMException('', 'AbortError'))
    await user.click(await button('Add to calendar, Cinema'))
    expect(click).not.toHaveBeenCalled()
    share.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
    await user.click(await button('Add to calendar, Cinema'))
    expect(click).toHaveBeenCalledOnce()
    click.mockRestore()
  })

  it('offers the planner from the two outing challenges only', async () => {
    render(
      <NavProvider>
        <OutingHint challengeId="lib:book-outing" />
        <OutingHint challengeId="lib:go-on-outing" />
        <OutingHint challengeId="lib:walk" />
      </NavProvider>,
    )
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Open the outing planner' })).toHaveLength(2))
    await act(() => dispatch({ type: 'saveOuting', outing: { what: 'Cinema', date: '2099-01-09', time: '19:00' } }))
    await waitFor(() => expect(screen.getAllByText('Next outing: Cinema')).toHaveLength(2))
  })
})
