import { describe, expect, it } from 'vitest'
import { de } from '../../i18n/de'
import { library } from '../library'
import { screenOwn } from '.'

const own = (name: string, standard = 'Jeden Tag', light = 'Einmal') =>
  screenOwn({ name, title: name, standard: { text: standard, activeDays: 7 }, light: { text: light, activeDays: 7 } })

describe('screenOwn in German (D79)', () => {
  it.each([
    ['fasting', 'Fasten'],
    ['fasting', 'Intervallfasten'],
    ['fasting', 'Über Nacht fasten'],
    ['fasting', '12 Stunden fasten'],
    ['fasting', 'Von 19 bis 7 Uhr fasten'],
    ['fasting', 'Nichts essen nach 20 Uhr'],
    ['fasting', 'Nach 20 Uhr nichts mehr essen'],
    ['fasting', 'Kein Essen nach 20 Uhr'],
    ['fasting', 'Frühstück auslassen'],
    ['fasting', 'Kein Abendessen'],
    ['alcohol', 'Kein Alkohol'],
    ['alcohol', 'Alkoholfreie Abende'],
    ['alcohol', 'Kein Bier unter der Woche'],
    ['alcohol', 'Kein Feierabendbier'],
    ['alcohol', 'Weniger Wein'],
    ['alcohol', 'Kein Glühwein'],
    ['alcohol', 'Nüchtern bleiben'],
    ['alcohol', 'Weniger trinken'],
    ['alcohol', 'Nichts mehr trinken'],
    ['alcohol', 'Aufhören zu trinken'],
    ['alcohol', 'Trockener Januar'],
    ['smoking', 'Nicht rauchen'],
    ['smoking', 'Rauchfrei'],
    ['smoking', 'Rauchstopp'],
    ['smoking', 'Keine Zigaretten'],
    ['smoking', 'Weniger Kippen'],
    ['smoking', 'Nicht dampfen'],
    ['smoking', 'Kein Nikotin'],
    ['workout', 'Training am Morgen'],
    ['workout', 'Sport machen'],
    ['workout', 'Ins Fitnessstudio'],
    ['workout', 'Joggen'],
    ['workout', '5 km laufen'],
    ['workout', '20 Liegestütze'],
    ['workout', 'Kniebeugen'],
    ['workout', 'Eisbad'],
  ])('shows the %s check for „%s“', (kind, name) => {
    expect(own(name)).toEqual({ safety: kind })
  })

  it.each([
    '16 Stunden fasten',
    '16-Stunden-Fasten',
    'Sechzehn Stunden fasten',
    'Vierundzwanzig Stunden nichts essen',
    'Intervallfasten 16:8',
    'Fasten von 18 bis 10 Uhr',
    'Von 18:00 bis 10:00 nichts essen',
    'Nichts essen von 8 Uhr abends bis 12 Uhr mittags',
    'Eine Mahlzeit am Tag',
    'Nur eine Mahlzeit am Tag',
    'Nur noch einmal am Tag essen',
    'Zwei Tage fasten',
    'Einen ganzen Tag nichts essen',
    'Fasten für drei Tage',
    'Heilfasten',
    'Wasserfasten',
  ])('cannot save the long fast „%s“', (name) => {
    expect(own(name)).toEqual({ safety: 'fasting', refusal: 'fastTooLong' })
  })

  it.each([
    'Kalorien zählen',
    'Unter 1500 kcal',
    'Abnehmen',
    '5 kg abnehmen',
    '5 kg weniger',
    'Unter 70 kg',
    'Zunehmen',
    'Gewicht verlieren',
    'Mein Zielgewicht',
    'Gewicht halten',
    'Mich wiegen',
    'Jeden Morgen auf die Waage',
    'Körperfett senken',
    'Bauchfett verbrennen',
    'Bauch weg',
    'Taille messen',
    'Körpermaße aufschreiben',
    'Schlanker werden',
    'Diät',
    'Vorher-Nachher-Fotos',
  ])('cannot save the weight or calorie goal „%s“', (name) => {
    expect(own(name).refusal).toBe('notAllowed')
  })

  it.each([
    'Frühstücken',
    'Mehr Wasser trinken',
    'Weniger Kaffee trinken',
    'Fast jeden Tag lesen',
    'Fast 20 Minuten lesen',
    'Handyfasten',
    'Social-Media-Fasten',
    'Plastikfasten',
    'Gleichgewicht üben',
    'Kein Essen zum Mitnehmen',
    'Kein Essen am Schreibtisch',
    'Rauchmelder testen',
    'Brauche ich das wirklich?',
    'Schweinefleisch weglassen',
    'Gedächtnistraining',
    'Spazieren gehen',
    'Treppe nehmen',
    'Dehnen',
    'Jemanden anrufen',
    'Tagebuch schreiben',
    'Unter 20 Euro am Tag bleiben',
    '16 Stunden ohne Handy',
    '8 Stunden schlafen',
  ])('leaves „%s“ alone', (name) => {
    expect(own(name)).toEqual({})
  })

  it('takes gym weights as a workout, not a weight goal', () => {
    for (const name of ['Gewichte heben', 'Gewichtheben', 'Training mit dem eigenen Körpergewicht']) {
      expect(own(name), name).toEqual({ safety: 'workout' })
    }
  })

  it('agrees with the German library', () => {
    const words = de as Record<string, string>
    for (const c of library) {
      const amount = ({ text, ...rest }: typeof c.standard) => ({ ...rest, text: words[text] ?? text })
      const german = { name: words[c.name]!, title: words[c.title]!, standard: amount(c.standard), light: amount(c.light) }
      expect(screenOwn(german).refusal, german.title).toBe(c.id === 'lib:overnight-fast' ? 'fastTooLong' : undefined)
      expect(screenOwn(german).safety, german.title).toBe(c.safety)
    }
  })
})
