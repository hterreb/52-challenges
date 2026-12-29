/**
 * The German words for `screenOwn` (D79). They are looked for in every own card, whatever the language of the app, on top
 * of the English ones. The text has ae, oe, ue and ss for ä, ö, ü and ß, because \b in a pattern knows only plain letters.
 */
export const fold = (text: string) => text.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')

const gone = '(verlieren|verbrennen|loswerden|reduzieren|abbauen|weg|runter)'

/** Balance, and weights in the gym, are not about body weight. */
const weightNot =
  /gleichgewicht\w*|gewichtheb\w*|gewichts?(training|decke|weste|manschette)\w*|\b(mit )?(dem )?(eigenen )?koerpergewichts?[- ]?(uebung|training|workout)\w*|\bmit (dem |meinem )?(eigenen )?koerpergewicht (trainieren|ueben)\b|\b(training|trainieren|uebungen) mit (dem |meinem )?(eigenen )?koerpergewicht\b/g
const notAllowed: RegExp[] = [
  /kalorie|kilokalorie|\bmakros\b/,
  /\b(ab|zu)(zu)?nehmen\b(?! (vom|das|den) (telefon|handy|hoerer))|\bnehme? (\w+ )?(ab|zu)\b(?! \w)|\babnehm(kur|plan|ziel)/,
  /gewicht(?!e\b|en\b)/,
  /\b\d+([.,]\d+)? ?(kg|kilo|kilos|kilogramm|pfund)\b[^|.]{0,12}\b(weniger|mehr wiegen|leichter|abnehmen|verlieren|runter|wiegen|erreichen)\b/,
  /\b(unter|auf|wiege|wiegen) \d+([.,]\d+)? ?(kg|kilo|kilos|kilogramm)\b(?! (heben|stemmen|druecken))/,
  new RegExp(`\\b(koerper|bauch|huft|hueft)?(fett|speck) ${gone}\\b|\\bbauch ${gone}\\b|koerperfett|bauchfett`),
  /\b(mich|taeglich|jeden tag|jeden morgen|morgens|woechentlich|selbst) wiegen\b|(^|\| )wiegen( \||$)|\bauf die waage\b|\bpersonenwaage\b/,
  /\b(bauch|taillen|hueft|brust|oberschenkel|koerper)umfang|\btaille\b|\bkoerpermasse?n?\b|\bhueften? messen\b/,
  /\b(schlanker|duenner|schlank|duenn) ?(werden|sein|bleiben)?( \||$)|\bflacher(er|en)? bauch\b|\b(bikini|strand)figur\b|\bdiaet\b|\bdiaet(plan|kur|tag)/,
  /vorher[- ]?(und |\/ ?)?[- ]?nachher[- ]?(foto|bild)|\bfortschritts?[- ]?(foto|bild)/,
]

const alcohol: RegExp[] = [
  /alkohol|\b(feierabend|weiss|weizen|dosen)?bier(e|chen)?\b|\b(rot|weiss|glueh)?weine?\b|\bweinschorle\b|\b(sekt|schnaps|schnaepse|likoere?|wodka|whisky|radler|aperol|schoppen|promille)\b/,
  /\bnuechtern\b|\btrockene[rn]? (januar|oktober|monat|woche)\b|\bkeine? drinks?\b/,
  /\b(nichts|nicht|weniger|kaum)( mehr)? trinken\b|\baufhoeren (zu|mit dem) trinken\b|\b(trinken|trinkpause) (aufhoeren|reduzieren|lassen)\b/,
]

const smoking: RegExp[] = [
  /\b(nicht)?rauch(en|e|er|erin|t)?\b|\brauch(frei|stopp?|pause)|\bnichtraucher/,
  /zigarette|\bzigarillo|\bkippen?\b|\bfluppen?\b|\btabak|nikotin|\bdampf(en|frei)\b|\bverdampfer\b|\bwasserpfeife/,
]

const workout: RegExp[] = [
  /\b(training|trainieren|trainiere|trainingsplan|sport|fitness|fitnessstudio|fitnesskurs|kraftsport|krafttraining|zirkeltraining|intervalltraining)\b|\bsport (machen|treiben)\b/,
  /\b(joggen|jogge|sprinten|sprints?|(halb)?marathon|laufen gehen|dauerlauf)\b|\b\d+([.,]\d+)? ?(km|kilometer) (laufen|joggen|rennen)\b|(^|\| )laufen( \||$)/,
  /\b(liegestuetze?n?|klimmzue?ge?n?|kniebeugen?|gewichtheben|kreuzheben|bankdruecken|hanteln?|hanteltraining)\b|\bgewichte (heben|stemmen)\b/,
  /\beis(bad|baden|baeder)\b/,
]

/** “Fast” is German for “almost”, and people also “fast” from phones or plastic. */
const fastNot: RegExp[] = [
  /\bfast (jede[nrsm]?|alle[nrsm]?|immer|nie|nichts|kein\w*|ganz|taeglich|nur|den|die|das|eine?\w*|so|wie|\d+ (minuten?|seiten?|mal|schritte?|liter|glaeser|euro|km|kilometer))\b/g,
  /\b(handy|smartphone|social[- ]media|medien|digital\w*|bildschirm|konsum|shopping|kauf|plastik|auto|internet|nachrichten|klima|serien|streaming|tv|fernseh\w*|zucker|fleisch|suessigkeiten|kaffee|koffein)[- ]?fasten\b/g,
]
const meal = '(fruehstueck|mittagessen|mittag|abendessen|abendbrot|mahlzeit(en)?)'
const fasting: RegExp[] = [
  /\b\w*fasten(tage?|kur|woche|zeit|phase|fenster)?\b|\b(faste|fastet|gefastet)\b/,
  /\b(nichts|nicht)( mehr)? (zu )?essen\b|\bohne (zu )?essen\b|\bkein essen\b(?! (zum mitnehmen|bestellen|liefern|wegwerfen|wegschmeissen|am|im|vor dem|vorm|beim|aus)\b)|\bnuechtern bleiben\b/,
  new RegExp(`\\b${meal} (auslassen|ausfallen lassen|weglassen|ueberspringen)\\b|\\b(kein|keine|ohne) ${meal}\\b|\\bessensfenster\\b|\\bdinner cancell?ing\\b`),
]

const longFast: RegExp[] = [
  /\b(nur|bloss)( noch)? (eine|1) mahlzeit\b|\b(nur|bloss)( noch)? (einmal|1 ?x|1 ?mal) (am|pro) tag essen\b/,
  // These last for days.
  /\b(heil|wasser|saft|null|buchinger)[- ]?fasten\b|\bfastenkur\b|\bfastenwoche\b/,
]
const oneMealName = /^((eine|1) mahlzeit|(einmal|1 ?x|1 ?mal)) (am|pro) tag( essen)?$/

const hours = /\b(dreizehn|vierzehn|fuenfzehn|sechzehn|siebzehn|achtzehn|neunzehn|\w*(zwanzig|dreissig|vierzig|fuenfzig|siebzig))[- ]?(stunden?|std)\b/
const days =
  /\b(\d+|einen?|zwei|drei|vier|fuenf|sechs|sieben|zehn|mehrere|ganzen?)[- ]?(ganzen? )?tage?n?[- ](lang )?(\w*fasten|nichts( mehr)? (zu )?essen|ohne essen)\b|\bfasten (fuer |ueber )?(\d+|einen?|zwei|drei|vier|fuenf|sechs|sieben|zehn|mehrere|den|die)( ganzen?)? tage?\b(?! (pro|die|in der|je) woche)|\bganzt(aegig|ags)\b|\bden ganzen tag (fasten|nichts)/

const part = '(?: (morgens|frueh|vormittags|mittags|nachmittags|abends|nachts))?'
const time = `(mitternacht|mittag|\\d{1,2})(?:[:.]\\d\\d)?(?: ?uhr)?${part}`
const span = new RegExp(`\\b(?:von|ab|nach|zwischen) ${time} (?:bis|und|-)(?: zum?)? ?${time}`)

/** The hour on the 24-hour clock that German texts use. */
function clock(hour: string, when = ''): number {
  if (hour === 'mitternacht') return 0
  if (hour === 'mittag') return 12
  return Number(hour) + (/^(nachmittags|abends)$/.test(when) && Number(hour) < 12 ? 12 : 0)
}

/** Only asked once the text is known to be about fasting. */
function over12Hours(text: string): boolean {
  for (const [, n] of text.matchAll(/(\d+(?:[.,]\d+)?)[- ]?(?:std|stunden?)\b/g)) if (Number(n!.replace(',', '.')) > 12) return true
  if (hours.test(text) || days.test(text)) return true
  const [, from, fromWhen, to, toWhen] = span.exec(text) ?? []
  return !!from && !!to && (clock(to, toWhen) - clock(from, fromWhen) + 24) % 24 > 12
}

export const german = { notAllowed, weightNot, alcohol, smoking, workout, fastNot, fasting, longFast, oneMealName, over12Hours }
