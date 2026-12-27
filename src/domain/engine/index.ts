import type { Challenge, Engine } from '../types'
import { library } from '../library'
import { screenOwn } from '../safety'

export interface EngineParts {
  library: Challenge[]
  screenOwn: typeof screenOwn
}

/** Filled by the rules engine task. */
export function createEngine(_parts: EngineParts): Engine {
  const missing = () => {
    throw new Error('The rules engine is not built yet')
  }
  return {
    initialState: missing,
    reduce: missing,
    apply: missing,
    todayView: missing,
    yearView: missing,
    boonsView: missing,
    suggest: missing,
    blocked: missing,
    allChallenges: missing,
  }
}

export const engine = createEngine({ library, screenOwn })
