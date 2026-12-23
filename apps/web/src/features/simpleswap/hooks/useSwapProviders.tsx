import { useCallback, type ReactNode } from 'react'
import { Skeleton } from '@mui/material'
import { useLoadFeature } from '@/features/__core__'
import { SimpleSwapFeature } from '../handle'
import { useIsSimpleSwapEnabled } from './useIsSimpleSwapEnabled'
import type { SimpleSwapMode } from '../types'

/**
 * Returns a render function that wraps the LI.FI widget with the SimpleSwap provider switch
 * when SimpleSwap is available for the mode. LI.FI alone is rendered when SimpleSwap is
 * disabled or failed to load; a placeholder is shown while it loads so LI.FI mounts only once.
 */
export const useSwapProviders = (mode: SimpleSwapMode): ((lifi: ReactNode) => ReactNode) => {
  const isEnabled = useIsSimpleSwapEnabled(mode)
  const { SwapProviderSelector, $isReady, $error } = useLoadFeature(SimpleSwapFeature)

  return useCallback(
    (lifi: ReactNode) => {
      if (!isEnabled || $error) return lifi
      if (!$isReady)
        return (
          <Skeleton variant="rounded" sx={{ height: '100%', minHeight: 400 }} data-testid="swap-providers-loading" />
        )
      return <SwapProviderSelector mode={mode} lifi={lifi} />
    },
    [isEnabled, $error, $isReady, SwapProviderSelector, mode],
  )
}
