import type { Challenge, Refusal, SafetyKind } from '../types'
import { fold, german } from './screenGerman'

/*
 * Best effort on free text (D8). When in doubt, show the check.
 * The text is lower case with straight apostrophes, and the fields are joined by ' | '. The German words are in screenGerman.ts.
 */

/** Weight, calories and body measurements are never a goal. */
const notAllowed: RegExp[] = [
  /calori|\bkcals?\b|\bcals\b|kilojoule|\bmacros\b/,
  /\b(lose|losing|gain|gaining|drop|dropping|shed|shedding|cut|cutting|track|tracking|log|logging|check|checking|watch|watching)\b[^|.]{0,12}\bweight\b(?! training)/,
  /\bweight[- ]?(loss|gain|goal|target|check|under|below|down)\b|\b(my|your|target|goal) weight\b|(^|\| )weight( \||$)/,
  /\bbody[- ]?weight\b(?![- ](exercise|training|work|squat|session|circuit|strength))/,
  /\b(lose|losing|drop|shed|gain|reach|get( down)? to|weigh)\b[^|.]{0,15}\d+([.,]\d+)? ?(kg|kilos?|lbs?|pounds?|stones?)\b/,
  /\b(lose|losing|drop|shed)\b[^|.]{0,12}\b(fat|a stone|(a few|some|one|two|three|four|five|ten) (kilos?|pounds|stone))\b|\bweight off\b|\boff the weight\b/,
  /\bweigh (myself|yourself|less|every|daily|each)\b|\bweigh(ing)?[- ]?ins?\b(?! on)|\bweighing (myself|yourself)\b/,
  /\b(step(ping)? on|get(ting)? on) (the )?scales?\b/,
  /\bbmi\b|body mass|body[- ]?fat|(belly|burn) fat|\bwaist|\bbody measurements?\b|\bmeasur\w*\b[^|.]{0,15}\b(hips|thighs|chest|arms|belly|stomach|body)\b/,
  /\b(inches|centimetres|cm) off\b|\b(thinner|skinnier|slimmer|slimming|slim down)\b|\bflat(ter)? (stomach|tummy|belly)\b/,
  /before[- ](and|&)[- ]after (photo|pic|picture)|\bprogress (photo|pic|picture)/,
  /\b5:2\b/,
]

const alcohol: RegExp[] = [
  /alcohol|booz[ey]|\b(beers?|wines?|vodka|whiske?y|gin|rum|tequila|cider|lager|ales?|liquor|prosecco|champagne|cocktails?|pints?)\b/,
  /\bsober\b|sobriety|\bno drinks\b|teetotal|dry (january|july)|\bsober october\b|\bhangover/,
  /\b(stop|quit|no|less|give up|cut (down|back) on) drinking\b(?! (water|coffee|tea|soda|sugar|fizzy|cola|juice|milk|energy|caffeine|sugary|soft))/,
  /\bdrink(ing)? less\b(?! (coffee|tea|soda|sugar|fizzy|cola|pop|juice|milk|energy|caffeine|sugary|soft))|\bdrink[- ]free\b/,
]

const smoking: RegExp[] = [
  /\bsmok(e|es|ed|ing|er|ers)\b|\bsmoke-?free\b/,
  /cigar|\bcigs?\b|\bciggies?\b|\bfags?\b|tobacco|nicotine|\bvap(e|es|ed|ing|er)\b|\be-?cigs?\b|\bsnus\b|shisha|hookah/,
]
/** Food and alarms are not about smoking. */
const smokingNot =
  /\bsmoked (salmon|mackerel|haddock|trout|fish|meat|ham|bacon|sausage|cheese|tofu|paprika|food)\b|\bsmoke (alarm|detector)s?\b/g

const workout: RegExp[] = [
  /work(ing)?[- ]?outs?\b|\bexercis(e|ing)\b(?! book)|\bgym\b|hiit\b|crossfit|boot ?camp/,
  /marathon|triathlon|\bultra[- ]?run|\bsprint(s|ing)?\b|\bjog(s|ging)?\b|\b\d+ ?(k|km|miles?) run\b|\brun(ning)? (a |an )?\d+ ?(k|km|miles?)\b/,
  /\bgo(ing)? (for a run|running)\b|(^|\| )(run|running)( every day| daily)?( \||$)/,
  /deadlift|power ?lifting|weight ?lifting|\blift(ing)? (heavy|weights)|\bweights at\b|\bweight training\b|strength training|burpees|\b(press|push|pull)[- ]?ups\b/,
  /ice bath|cold plunge/,
]

/** “Fast” as speed, or as a break from screens. */
const fastNot: RegExp[] = [
  /\b(walk|walking|run|running|jog|type|typing|read|reading|talk|talking|speak|speaking|cycle|cycling|swim|swimming|move|pedal|go|asleep|act|reply|respond|think|drive|eat|eating)( (too|very|really))? fast(er)?\b/g,
  /\bfast(er)?[- ](walk|walking|run|running|food|pace|paced|typing|reading|lane|asleep)\b/g,
  /\b(social media|social|media|phone|screen|dopamine|digital|news|tech|tv|spending|shopping)[- ]fast(ing)?\b/g,
  /\bfast(ing)? from (social media|my phone|phones?|screens?|news|tv|shopping|spending)\b/g,
]

const fasting: RegExp[] = [
  /\bfasting\b|\bfasted\b|\bfasts\b|(^|\| )(fast|fast daily|daily fast)( \||$)/,
  /\b(a|an|the|my|overnight|water|juice|dry|food|intermittent|daily|weekly|morning|evening|night|nightly|weekend|sunrise|sunset|lent|lenten|monday|friday|day|days|hour|hours|hr|hrs|\d+ ?h)[- ]fast\b/,
  /\bfast (for|until|till|from|after|before|between|every|on|overnight|once|twice|one|two|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|\d)/,
  /\b(no|without|skip|skipping|stop) (food|eating)\b(?! (in front|at (my|the) desk|out\b|meat|sugar))|\b(don't|do not|not) eat(ing)? (for|until|till|after)\b/,
  /\beating window\b|\bskip(ping)? (breakfast|lunch|dinner|supper|meals?)\b/,
]

/** Ways of writing a fast over 12 hours that need no other word. */
const longFast: RegExp[] = [
  /\bomad\b/,
  /\b(eat(ing)?|only|just)( only| just)? (one|1|a single) meal (a|per|each) day\b|\b(one|1) meal (a|per|each) day (only|diet)\b/,
]
/** As a name this is a fast. As an amount it is not: the library has “One meal a day” of good food. */
const oneMealName = /^(one|1) meal (a|per) day$/

const words: Record<string, number> = {
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50,
}
const wordHours = new RegExp(`\\b(${Object.keys(words).join('|')})([- ](one|two|three|four|five|six|seven|eight|nine))?[- ]?(hours?|hrs?)\\b`)

/** Hour of the day, 0 to 23, from '7pm', '19:00', 'noon'. */
function clock(hour: string, half?: string): number {
  if (hour === 'noon' || hour === 'midday') return 12
  if (hour === 'midnight') return 0
  const h = Number(hour)
  return half ? (h % 12) + (half === 'pm' ? 12 : 0) : h
}

const time = '(noon|midday|midnight|\\d{1,2})(:\\d\\d)? ?(am|pm)?'
const span = new RegExp(`\\b(?:from|after|between) ${time} (?:to|until|till|and|-) ?${time}`)

/** Only asked once the text is known to be about fasting. */
function over12Hours(text: string): boolean {
  for (const [, n] of text.matchAll(/(\d+(?:[.,]\d+)?)\+?[- ]?(?:h|hr|hrs|hours?)\b/g)) {
    if (Number(n.replace(',', '.')) > 12) return true
  }
  if (wordHours.test(text)) return true
  if (/\b(\d+|a|one|two|three|four|five|whole|full|entire|all)[- ]?days?[- ](water |juice |dry )?fast\b/.test(text)) return true
  if (/\bfast(ing)? (for )?(a|one|two|three|four|five|\d+|the whole|all)[- ]days?\b|\ball[- ]day fast/.test(text)) return true
  // “12 noon” is noon, and “12 midnight” is midnight.
  const m = span.exec(text.replace(/\b12 ?(noon|midday|midnight)\b/g, '$1'))
  if (!m) return false
  const [, from, fromMinutes, fromHalf, to, toMinutes, toHalf] = m
  // A bare '7' could be morning or evening. '07:00' and '20' are on the 24-hour clock.
  const known = (hour: string, minutes?: string, half?: string) =>
    !!(minutes || half) || !/^\d/.test(hour) || Number(hour) > 12
  if (!known(from, fromMinutes, fromHalf) || !known(to, toMinutes, toHalf)) return false
  return (clock(to, toHalf) - clock(from, fromHalf) + 24) % 24 > 12
}

/** '16:8', '18/6': the two parts make a whole day. */
const ratio = (text: string) =>
  [...text.matchAll(/\b(\d\d)\s?[:/]\s?(\d\d?)\b/g)].some(([, a, b]) => Number(a) > 12 && Number(a) + Number(b) === 24)

const any = (patterns: RegExp[], text: string) => patterns.some((p) => p.test(text))

/** Looks for words on fasting, alcohol, smoking, calories and weight in an own challenge (D8). */
export function screenOwn(
  challenge: Pick<Challenge, 'name' | 'title' | 'standard' | 'light'>,
): { safety?: SafetyKind; refusal?: Refusal } {
  const { name, title, standard, light } = challenge
  const clean = (part = '') => fold(part.trim().toLowerCase()).replace(/’/g, "'").replace(/\s+/g, ' ')
  const text = [name, title, standard.text, standard.unit, light.text, light.unit].map(clean).join(' | ')

  const food = [...fastNot, ...german.fastNot].reduce((t, p) => t.replace(p, ' '), text)
  const tooLong = ratio(text) || any([...longFast, ...german.longFast], food) || [name, title].some((part) => any([oneMealName, german.oneMealName], clean(part)))
  const fast = tooLong || any([...fasting, ...german.fasting], food)

  // One check per challenge: the most dangerous one first.
  const safety: SafetyKind | undefined = any([...alcohol, ...german.alcohol], text)
    ? 'alcohol'
    : fast
      ? 'fasting'
      : any([...smoking, ...german.smoking], text.replace(smokingNot, ' '))
        ? 'smoking'
        : any([...workout, ...german.workout], text)
          ? 'workout'
          : undefined

  const refusal: Refusal | undefined = any(notAllowed, text) || any(german.notAllowed, text.replace(german.weightNot, ' '))
    ? 'notAllowed'
    : tooLong || (fast && (over12Hours(food) || german.over12Hours(food)))
      ? 'fastTooLong'
      : undefined

  return { ...(safety && { safety }), ...(refusal && { refusal }) }
}
