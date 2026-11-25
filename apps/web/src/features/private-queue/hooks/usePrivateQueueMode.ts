import { FEATURES } from '@safe-global/utils/utils/chains'
import { useHasFeature } from '@/hooks/useChains'
import useSafeInfo from '@/hooks/useSafeInfo'
import { useAppSelector } from '@/store'
import { selectPrivateQueueMode } from '../store'
import type { PrivateQueueMode } from '../types'

/**
 * Mode stored for the given Safe, gated by the PRIVATE_QUEUE flag of the current (URL) chain, not of `chainId`.
 * Callers pass a Safe on the current chain; the egress guard checks the flag per chain on its own.
 */
export const usePrivateQueueModeFor = (chainId?: string, safeAddress?: string): PrivateQueueMode => {
  const isEnabled = useHasFeature(FEATURES.PRIVATE_QUEUE)
  const mode = useAppSelector((state) =>
    chainId && safeAddress ? selectPrivateQueueMode(state, chainId, safeAddress) : 'off',
  )
  return isEnabled ? mode : 'off'
}

export const usePrivateQueueMode = (): PrivateQueueMode => {
  const { safe, safeAddress } = useSafeInfo()
  const mode = usePrivateQueueModeFor(safe.chainId, safeAddress)
  return safe.deployed ? mode : 'off'
}
