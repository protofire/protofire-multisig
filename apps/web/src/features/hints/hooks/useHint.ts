import { useMemo } from 'react'
import { HINTS } from '../catalog'
import { debugFatigueRules } from '../engine/debug'
import { selectHint } from '../engine/selectHint'
import type { Hint, HintContextOverrides, HintPlacement } from '../types'
import { useHintContext } from './useHintContext'
import { useHintsDebugMode } from './useHintsDebugMode'
import { useIsHintsEnabled } from './useIsHintsEnabled'

/**
 * Returns the single best hint for a placement, or `undefined` when there is none
 * or FEATURE_HINTS is off (or still loading). The debug mode skips the frequency rules but respects dismissed / snoozed / done.
 * `overrides` adds context only the slot knows (e.g. the executed tx); keep it memoised.
 */
export const useHint = (placement: HintPlacement, overrides?: HintContextOverrides): Hint | undefined => {
  const isEnabled = useIsHintsEnabled()
  const [isDebug] = useHintsDebugMode()
  const baseCtx = useHintContext()
  const ctx = useMemo(() => (overrides ? { ...baseCtx, ...overrides } : baseCtx), [baseCtx, overrides])

  return useMemo(
    () => (isEnabled ? selectHint(HINTS, placement, ctx, isDebug ? debugFatigueRules : undefined) : undefined),
    [isEnabled, isDebug, placement, ctx],
  )
}
