/** “I’ll do it after…”, with an own text and an optional reminder time. */
import type { Cue } from '../../domain/types'
import { ChipGroup, Field } from '../../ui'

const PLACES = ['Breakfast', 'Lunch', 'Work', 'Dinner']
const OTHER = 'Something else'

export interface CueDraft {
  choice?: string
  text: string
  time: string
}

export const emptyCue: CueDraft = { text: '', time: '' }

export function toCue({ choice, text, time }: CueDraft): Cue | undefined {
  const own = text.trim().replace(/^after\s+/i, '')
  const after = choice === OTHER ? own : choice?.toLowerCase()
  return after ? { text: `After ${after}`, ...(time && { time }) } : undefined
}

export function CuePicker({ value, onChange }: { value: CueDraft; onChange: (value: CueDraft) => void }) {
  return (
    <>
      <ChipGroup
        legend="I’ll do it after…"
        options={[...PLACES, OTHER].map((p) => ({ value: p, label: p }))}
        value={value.choice}
        onChange={(choice) => onChange({ ...value, choice })}
      />
      {value.choice === OTHER && (
        <Field label="After what?" value={value.text} maxLength={60} onChange={(e) => onChange({ ...value, text: e.target.value })} />
      )}
      {value.choice && (
        <Field label="Reminder time (optional)" type="time" value={value.time} onChange={(e) => onChange({ ...value, time: e.target.value })} />
      )}
    </>
  )
}
