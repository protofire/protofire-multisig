import type { Hint, HintContext, HintState } from '../types'
import { isHintStateActive } from '../services/hintStorage'
import { isClosedByUser, passesFatigueRules, type FatigueCheck } from './fatigue'
import { isFlagEnabled, selectHint } from './selectHint'

// Used by the debug mode instead of the fatigue rules: skips the frequency rules
// (first visits, session limit, cooldown, loading tip cap) but keeps the user's own choices
export const debugFatigueRules: FatigueCheck = (hint, ctx) => !isClosedByUser(hint, ctx)

export type HintDebugRow = {
  hint: Hint
  isFlagEnabled: boolean
  isEligible: boolean
  isSuppressed: boolean
  passesFatigue: boolean
  // Stored state, undefined when none or the snooze has expired
  state: HintState | undefined
  // Whether this hint wins its placement with the given fatigue check
  isSelected: boolean
}

/**
 * Evaluates every rule of every hint separately, for the debug panel.
 */
export const getHintDebugRows = (
  hints: readonly Hint[],
  ctx: HintContext,
  fatigueCheck: FatigueCheck = passesFatigueRules,
): HintDebugRow[] =>
  hints.map((hint) => {
    const state = ctx.hintStates[hint.id]

    return {
      hint,
      isFlagEnabled: isFlagEnabled(hint, ctx),
      isEligible: hint.isEligible(ctx),
      isSuppressed: hint.isSuppressed(ctx),
      passesFatigue: passesFatigueRules(hint, ctx),
      state: isHintStateActive(state, ctx.now) ? state : undefined,
      isSelected: selectHint(hints, hint.placement, ctx, fatigueCheck)?.id === hint.id,
    }
  })
