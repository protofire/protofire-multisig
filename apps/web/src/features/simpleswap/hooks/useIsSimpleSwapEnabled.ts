import { useCurrentChain } from '@/hooks/useChains'
import { hasFeature, isTronChain } from '@safe-global/utils/utils/chains'
import { SIMPLESWAP_FEATURE_FLAGS } from '../constants'
import type { SimpleSwapMode } from '../types'

export const useIsSimpleSwapEnabled = (mode: SimpleSwapMode): boolean => {
  const chain = useCurrentChain()

  if (!chain) return false

  return isTronChain(chain.chainId) && hasFeature(chain, SIMPLESWAP_FEATURE_FLAGS[mode])
}
