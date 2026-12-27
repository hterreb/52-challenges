import type { Challenge, Refusal, SafetyKind } from '../types'

/** Looks for words on fasting, alcohol, smoking, calories and weight in an own challenge (D8). Filled by the library task. */
export function screenOwn(_challenge: Pick<Challenge, 'name' | 'title' | 'standard' | 'light'>): { safety?: SafetyKind; refusal?: Refusal } {
  return {}
}
