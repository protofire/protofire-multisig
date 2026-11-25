import useSafeInfo from '@/hooks/useSafeInfo'
import { useAppSelector } from '@/store'
import { selectMaxPendingPrivateNonce } from '../store'
import { usePrivateQueueMode } from './usePrivateQueueMode'

export const usePrivateRecommendedNonce = (): number | undefined => {
  const mode = usePrivateQueueMode()
  const { safe, safeAddress } = useSafeInfo()
  const maxPending = useAppSelector((state) => selectMaxPendingPrivateNonce(state, safe.chainId, safeAddress))

  if (mode !== 'links') return undefined
  return maxPending === undefined ? safe.nonce : Math.max(safe.nonce, maxPending + 1)
}
