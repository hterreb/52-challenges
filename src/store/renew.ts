/** Data from before 29 December 2026 in the terms of today. For this phone, backup files and sync with an older app. */
import type { AppState, Settings } from '../domain/types'

/** “Go on an outing” became a part of “Plan an outing” (D61). Its weeks and check-ins stay. */
export function renewCards(state: AppState): AppState {
  const text = JSON.stringify(state)
  if (!text.includes('"lib:go-on-outing"')) return state
  // Whole values only: the ID of a run holds the old name too, and an ID never changes.
  const renamed = JSON.parse(text.replaceAll('"lib:go-on-outing"', '"lib:book-outing"')) as AppState
  // Both cards could be saved for later.
  const saved = new Map(renamed.saved.sort((a, b) => a.updatedAt - b.updatedAt).map((card) => [card.id, card]))
  return { ...renamed, saved: [...saved.values()] }
}

/** The evening started at 18:00 for everyone who did not change it (D58). */
export const renewEvening = (settings: Settings): Settings =>
  settings.eveningTime === '18:00' ? { ...settings, eveningTime: '20:00' } : settings
