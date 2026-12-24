import type { Hint, HintContext, HintPlacement } from '../types'
import { passesFatigueRules, type FatigueCheck } from './fatigue'

export const isFlagEnabled = (hint: Hint, ctx: HintContext): boolean =>
  !hint.featureFlag || ctx.enabledFeatures.includes(hint.featureFlag)

export const isHintShowable = (hint: Hint, ctx: HintContext): boolean =>
  isFlagEnabled(hint, ctx) && hint.isEligible(ctx) && !hint.isSuppressed(ctx)

/**
 * Picks the single best hint for a placement: flag-enabled, eligible, not suppressed,
 * allowed by the fatigue rules, then highest priority. Ties keep catalog order.
 */
export const selectHint = (
  hints: readonly Hint[],
  placement: HintPlacement,
  ctx: HintContext,
  passesFatigue: FatigueCheck = passesFatigueRules,
): Hint | undefined =>
  hints
    .filter((hint) => hint.placement === placement && isHintShowable(hint, ctx) && passesFatigue(hint, ctx))
    .reduce<Hint | undefined>((best, hint) => (!best || hint.priority > best.priority ? hint : best), undefined)
