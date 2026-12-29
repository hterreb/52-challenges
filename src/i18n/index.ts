/**
 * The words of the interface (D79). The English text is the key, so the code reads as the screen does. What is stored
 * stays English too: a card, an amount or a unit is translated where it is shown.
 */
import { de } from './de'

export type Language = 'en' | 'de'
/** A text with a German version. One without does not compile. */
export type Text = keyof typeof de
type Values = Record<string, string | number>

let language: Language = 'en'

/** Called before anything is drawn, by the app and by the service worker. */
export const setLanguage = (next: Language) => {
  language = next
}
export const currentLanguage = () => language

/** The language that was chosen, or else the first one of the phone that the app speaks. */
export function languageFor(chosen?: Language): Language {
  if (chosen) return chosen
  return navigator.languages?.map((l) => l.slice(0, 2).toLowerCase()).find((l): l is Language => l === 'en' || l === 'de') ?? 'en'
}

/** For dates and names of countries. */
export const locale = () => (language === 'de' ? 'de-DE' : 'en-GB')

/** 'Saturday 9 January' or 'Samstag, 9. Januar', from a local calendar day. */
export function dateText(date: string, options: Intl.DateTimeFormatOptions): string {
  const [y, m, d] = date.split('-').map(Number)
  const at = new Date(y!, m! - 1, d)
  const format = new Intl.DateTimeFormat(locale(), options)
  // Some browsers put a comma into the English one, and some do not.
  return language === 'de' ? format.format(at) : format.formatToParts(at).map((p) => (p.type === 'literal' ? ' ' : p.value)).join('')
}

const fill = (text: string, values: Values) => text.replace(/\{(\w+)\}/g, (whole, name: string) => String(values[name] ?? whole))

/** `t('{title} is hidden', { title })`. What follows “|” is for the translator only: `t('Light|theme')`. */
export const t = (text: Text, values?: Values): string => {
  const words = language === 'de' ? de[text] : text.split('|')[0]!
  return values ? fill(words, values) : words
}

/** One text for 1 and one for every other number. `{n}` is the number. */
export const tn = (n: number, one: Text, many: Text, values?: Values) => t(n === 1 ? one : many, { n, ...values })

/** For data: a title, an amount or a unit from the library. What the person wrote has no translation and stays as it is. */
export function tr(text: string): string {
  if (language === 'en') return text
  if (Object.hasOwn(de, text)) return de[text as Text]
  // An amount with a number of the person's own: '25 minutes', '3 a day'.
  const [, number, unit] = /^(\d+) (.+)$/.exec(text) ?? []
  return unit && Object.hasOwn(de, unit) ? `${number} ${de[unit as Text]}` : text
}

/** A cue that the app wrote is stored in English: 'After breakfast', 'At 18:00'. */
export const cueText = (text: string) => {
  const time = /^At (\d\d:\d\d)$/.exec(text)?.[1]
  return time ? t('At {time}', { time }) : tr(text)
}
