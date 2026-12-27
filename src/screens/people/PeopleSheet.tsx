import { useState } from 'react'
import { dialable, suggestPerson } from '../../domain/engine/people'
import { localDate } from '../../domain/engine/dates'
import type { AppState, LocalDate, Person } from '../../domain/types'
import { useNav } from '../../nav'
import { useAppState, useNow } from '../../store'
import { Button, ChipGroup, Field, Notice, Sheet } from '../../ui'
import { CallText, DeleteButton, ErrorText, dayText, useSave } from './shared'

const KINDS: { value: Person['kind']; label: string }[] = [
  { value: 'friend', label: 'Friend' },
  { value: 'relative', label: 'Relative' },
  { value: 'other', label: 'Other' },
]

export const lastText = (last: LocalDate | undefined, today: LocalDate) =>
  last ? `Last in a check-in on ${dayText(last, today)}.` : 'Not in a check-in yet.'

/** The browser's own contact picker. Only some Android browsers have it. */
interface Contacts {
  select(properties: string[], options: { multiple: boolean }): Promise<{ name?: string[]; tel?: string[] }[]>
}
const contactPicker = () => ('ContactsManager' in window ? (navigator as { contacts?: Contacts }).contacts : undefined)

/** `edit` is 'new' or a person's ID: the form, on top of the list. */
export function PeopleSheet({ edit }: { edit?: string }) {
  const { close } = useNav()
  const state = useAppState()
  const person = state?.people.find((p) => p.id === edit)
  return (
    <Sheet title={edit === 'new' ? 'Add a person' : edit ? 'Edit person' : 'People'} onClose={close}>
      {state && (edit ? (edit === 'new' || person) && <PersonForm person={person} /> : <List state={state} />)}
    </Sheet>
  )
}

function List({ state }: { state: AppState }) {
  const { open } = useNav()
  const today = localDate(useNow())
  const [shown, setShown] = useState<string>()
  const suggestion = suggestPerson(state.people, state.checkIns, today)
  const people = [...state.people].sort((a, b) => a.name.localeCompare(b.name))
  return (
    <>
      {suggestion && (
        <Notice
          title={`Today you could get in touch with ${suggestion.person.name}`}
          actions={dialable(suggestion.person.phone) && <CallText person={suggestion.person} />}
        >
          {lastText(suggestion.last, today)}
        </Notice>
      )}
      {!people.length && <p>Add the people you’d like to keep in touch with. Their names stay on this phone.</p>}
      <ul className="pp-list">
        {people.map((p) => (
          <li key={p.id} className="pp-item">
            <button type="button" className="pp-name" aria-expanded={shown === p.id} onClick={() => setShown(shown === p.id ? undefined : p.id)}>
              <b>{p.name}</b>
              <span className="ui-quiet">{KINDS.find((k) => k.value === p.kind)!.label}</span>
            </button>
            {shown === p.id && (
              <>
                {!dialable(p.phone) && (
                  <p>{p.phone ? 'This number can’t be used to call or text. Choose Edit to check it.' : 'To call or text from here, choose Edit and add a phone number.'}</p>
                )}
                <div className="ui-actions">
                  <CallText person={p} />
                  <Button variant="outline" aria-label={`Edit ${p.name}`} onClick={() => open('people', p.id)}>
                    Edit
                  </Button>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      <div className="ui-grow" />
      <Button onClick={() => open('people', 'new')}>Add a person</Button>
    </>
  )
}

function PersonForm({ person }: { person?: Person }) {
  const { close } = useNav()
  const [name, setName] = useState(person?.name ?? '')
  const [kind, setKind] = useState<Person['kind']>(person?.kind ?? 'friend')
  const [phone, setPhone] = useState(person?.phone ?? '')
  const { error, setError, save } = useSave({ invalidInput: 'Add a name first.' })
  const picker = contactPicker()

  const pick = async () => {
    setError('')
    try {
      const [contact] = await picker!.select(['name', 'tel'], { multiple: false })
      // Nothing chosen: keep what is in the form.
      if (contact?.name?.[0]) setName(contact.name[0])
      if (contact?.tel?.[0]) setPhone(contact.tel[0])
    } catch {
      setError('Your contacts could not be opened. You can type the name instead.')
    }
  }

  return (
    <form
      className="pp-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault()
        const number = phone.trim()
        if (number && !dialable(number)) return setError('Check the phone number. Use digits, spaces and + only, or leave it empty.')
        save({ type: 'savePerson', id: person?.id, person: { name, kind, phone: number || undefined } }, close)
      }}
    >
      {picker && (
        <div>
          <Button variant="outline" onClick={pick}>
            Pick from contacts
          </Button>
          <p className="ui-hint">Only the one you pick is copied. Nothing is uploaded.</p>
        </div>
      )}
      <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" />
      <ChipGroup legend="Who are they?" options={KINDS} value={kind} onChange={setKind} />
      <Field label="Phone number (optional)" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="off" />
      <ErrorText>{error}</ErrorText>
      <Button type="submit">Save</Button>
      {person && <DeleteButton what={person.name} onDelete={() => save({ type: 'deletePerson', id: person.id }, close)} />}
    </form>
  )
}
