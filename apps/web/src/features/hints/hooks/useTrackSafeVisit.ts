import { useEffect } from 'react'
import useChainId from '@/hooks/useChainId'
import useSafeInfo from '@/hooks/useSafeInfo'
import { recordSessionSafeVisit } from '../services/hintStorage'
import { useIsHintsEnabled } from './useIsHintsEnabled'

/**
 * Counts a visit to the open Safe once per page load (used by the "first visits" fatigue rule).
 * Mounted once at the app root; does nothing while FEATURE_HINTS is off.
 */
export const useTrackSafeVisit = (): void => {
  const isEnabled = useIsHintsEnabled()
  const chainId = useChainId()
  const { safeAddress, safeLoaded } = useSafeInfo()

  useEffect(() => {
    if (!isEnabled || !safeLoaded || !safeAddress) return
    recordSessionSafeVisit(chainId, safeAddress)
  }, [isEnabled, safeLoaded, chainId, safeAddress])
}
