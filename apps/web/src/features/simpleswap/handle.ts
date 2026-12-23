import type { FeatureHandle } from '@/features/__core__'
import type { SimpleSwapContract } from './contract'
import { useIsSimpleSwapEnabled } from './hooks/useIsSimpleSwapEnabled'

// Gating is per mode (SIMPLESWAP_SWAP / SIMPLESWAP_BRIDGE) and Tron-only, so the handle
// can't rely on a single folder-derived flag. It loads when either mode is available;
// consumers must still check useIsSimpleSwapEnabled(mode) for their own mode.
const useIsAnySimpleSwapModeEnabled = (): boolean => {
  const isSwapEnabled = useIsSimpleSwapEnabled('swap')
  const isBridgeEnabled = useIsSimpleSwapEnabled('bridge')
  return isSwapEnabled || isBridgeEnabled
}

export const SimpleSwapFeature: FeatureHandle<SimpleSwapContract> = {
  name: 'simpleswap',
  useIsEnabled: useIsAnySimpleSwapModeEnabled,
  load: () => import('./feature'),
}
