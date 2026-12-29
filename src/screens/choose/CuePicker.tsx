/** “I’ll do it after…”, with an own text and an optional reminder time. */
import type { Cue } from '../../domain/types'
import { ChipGroup, Field } from '../../ui'
import { t, tr } from '../../i18n'

/** The reminder time a ready-made cue fills in. */
const TIMES: Record<string, string> = { Breakfast: '08:00', Lunch: '13:00', Work: '18:00', Dinner: '19:30' }
const PLACES = Object.keys(TIMES)
const OTHER = 'Something else'

export interface CueDraft {
  choice?: string
  text: string
  time: string
  /** The person set the time, so another cue leaves it alone. */
  typed?: true
}

export const emptyCue: CueDraft = { text: '', time: '' }

/** Where the picker starts for a card that has a cue already. A time that no ready-made cue fills in is the person’s own. */
export const draftOf = (cue?: Cue): CueDraft =>
  cue?.time && !Object.values(TIMES).includes(cue.time) ? { text: '', time: cue.time, typed: true } : emptyCue

export function toCue({ choice, text, time }: CueDraft): Cue | undefined {
  const own = text.trim().replace(/^(after|nach)\s+/i, '')
  // What the app writes is stored in English, and what the person wrote in their language.
  const after = choice === OTHER ? own && t('After {after}', { after: own }) : choice && `After ${choice.toLowerCase()}`
  return after ? { text: after, ...(time && { time }) } : undefined
}

export function CuePicker({ value, onChange }: { value: CueDraft; onChange: (value: CueDraft) => void }) {
  return (
    <>
      <ChipGroup
        legend={t('I’ll do it after…')}
        options={[...PLACES, OTHER].map((p) => ({ value: p, label: tr(p) }))}
        value={value.choice}
        onChange={(choice) => onChange({ ...value, choice, time: value.typed ? value.time : (TIMES[choice] ?? '') })}
      />
      {value.choice === OTHER && (
        <Field label={t('After what?')} value={value.text} maxLength={60} onChange={(e) => onChange({ ...value, text: e.target.value })} />
      )}
      {value.choice && (
        <Field label={t('Reminder time (optional)')} type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value, typed: true })} />
      )}
    </>
  )
}
