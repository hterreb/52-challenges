/** Rules for the people list and the outing planner (features 15 and 16). */
import type { CheckIn, LocalDate, Outing, Person } from '../types'

/** The kind of person a challenge is about. Any kind, if it names none. */
export const kindFor = (challengeId?: string): Person['kind'] | undefined =>
  challengeId === 'lib:friend' ? 'friend' : challengeId === 'lib:relative' ? 'relative' : undefined

const key = (name: string) => name.trim().toLocaleLowerCase()

/**
 * The person not contacted for longest, someone never contacted first. Nobody already contacted today.
 * A contact is a check-in that names the person.
 */
export function suggestPerson(
  people: Person[], checkIns: CheckIn[], today: LocalDate, challengeId?: string,
): { person: Person; last?: LocalDate } | undefined {
  const last = new Map<string, LocalDate>()
  for (const { person, date, deleted } of checkIns) {
    if (person && !deleted && date > (last.get(key(person)) ?? '')) last.set(key(person), date)
  }
  const kind = kindFor(challengeId)
  return people
    .filter((p) => !p.deleted && (!kind || p.kind === kind))
    .map((person) => ({ person, last: last.get(key(person.name)) }))
    .filter((s) => s.last !== today)
    .sort((a, b) => (a.last ?? '').localeCompare(b.last ?? '') || a.person.name.localeCompare(b.person.name))[0]
}

/**
 * A phone number that is safe to put after `tel:` or `sms:`, or undefined. Only digits and a leading +
 * get through: * and # could dial a service code, and , or ; would dial on after the call connects.
 */
export function dialable(phone: string | undefined): string | undefined {
  // Contacts often carry invisible direction marks and typographic dashes.
  let text = (phone ?? '').replace(/\p{Cf}/gu, '').trim()
  // '+44 (0)20 …': the 0 in brackets is left out when dialling from abroad.
  if (text.startsWith('+')) text = text.replace('(0)', '')
  if (!/^\+?[\d\s().\/\p{Pd}]+$/u.test(text)) return undefined
  const digits = text.replace(/\D/g, '')
  if (digits.length < 3 || digits.length > 15) return undefined
  return text.startsWith('+') ? `+${digits}` : digits
}

/** Coming outings (today included) soonest first, past ones latest first. */
export function splitOutings(outings: Outing[], today: LocalDate) {
  const when = (o: Outing) => `${o.date} ${o.time ?? ''}`
  const sorted = outings.filter((o) => !o.deleted).sort((a, b) => when(a).localeCompare(when(b)))
  return { coming: sorted.filter((o) => o.date >= today), past: sorted.filter((o) => o.date < today).reverse() }
}
