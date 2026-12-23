import {
  HINT_SNOOZE_MS,
  INLINE_HINT_COOLDOWN_MS,
  MAX_INLINE_HINTS_PER_SESSION,
  MAX_LOADING_TIP_SHOWS,
  NO_HINTS_FIRST_SAFE_VISITS,
} from '../constants'
import { isHintStateActive } from '../services/hintStorage'
import type { Hint, HintContext } from '../types'

export type FatigueCheck = (hint: Hint, ctx: HintContext) => boolean

// Dismissed, done, or snoozed until a time still in the future
export const isClosedByUser = (hint: Hint, ctx: HintContext): boolean =>
  isHintStateActive(ctx.hintStates[hint.id], ctx.now)

// Only applies inside a Safe: the Safe creation screen has no visits to count
export const isWithinFirstSafeVisits = ({ visitCount }: HintContext): boolean =>
  visitCount !== undefined && visitCount <= NO_HINTS_FIRST_SAFE_VISITS

export const isSessionLimitReached = ({ sessionInlineCount }: HintContext): boolean =>
  sessionInlineCount >= MAX_INLINE_HINTS_PER_SESSION

export const isInCooldown = ({ lastInlineShownAt, now }: HintContext): boolean =>
  lastInlineShownAt !== undefined && now - lastInlineShownAt < INLINE_HINT_COOLDOWN_MS

// Rotation: a loading tip shown often enough in this Safe gives way to the next one
export const isLoadingTipCapReached = (hint: Hint, { loadingTipShows }: HintContext): boolean =>
  (loadingTipShows[hint.id] ?? 0) >= MAX_LOADING_TIP_SHOWS

// A hint already shown this session keeps showing; it was counted when it first appeared
const passesInlineLimits = (hint: Hint, ctx: HintContext): boolean =>
  ctx.sessionShownHintIds.includes(hint.id) || (!isSessionLimitReached(ctx) && !isInCooldown(ctx))

/**
 * The fatigue rules. Loading tips are exempt from the session limit and the cooldown,
 * and instead stop after MAX_LOADING_TIP_SHOWS shows (rotation).
 */
export const passesFatigueRules: FatigueCheck = (hint, ctx) =>
  !isClosedByUser(hint, ctx) &&
  !isWithinFirstSafeVisits(ctx) &&
  (hint.surface === 'loading' ? !isLoadingTipCapReached(hint, ctx) : passesInlineLimits(hint, ctx))

export const getSnoozeUntil = (now: number): number => now + HINT_SNOOZE_MS
