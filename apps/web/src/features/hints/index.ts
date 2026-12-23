import { createFeatureHandle, type FeatureHandle } from '@/features/__core__'
import { FEATURES } from '@safe-global/utils/utils/chains'
import type { HintsContract } from './contract'
import { useIsHintsEnabled } from './hooks/useIsHintsEnabled'

export const HintsFeature: FeatureHandle<HintsContract> = {
  ...createFeatureHandle<HintsContract>('hints', FEATURES.FEATURE_HINTS),
  useIsEnabled: useIsHintsEnabled,
}

export type { HintsContract } from './contract'
export type { Hint, HintContext, HintCta, HintId, HintState, HintSurface } from './types'
export { HintPlacement } from './types'

export { useIsHintsEnabled, useHintsDevOverride } from './hooks/useIsHintsEnabled'
export { useHintsDebugMode } from './hooks/useHintsDebugMode'
export { useHintContext } from './hooks/useHintContext'
export { useHint } from './hooks/useHint'
export { useTrackTxCreation } from './hooks/useTrackTxCreation'
export { useTrackSafeVisit } from './hooks/useTrackSafeVisit'
