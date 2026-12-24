import { useMemo } from 'react'
import useChainId from '@/hooks/useChainId'
import useSafeInfo from '@/hooks/useSafeInfo'
import useWallet, { useSigner } from '@/hooks/wallets/useWallet'
import type { HintScope } from '../services/hintStorage'

/**
 * The signer + Safe + chain that hint state is stored for.
 * Used both to read hint state (useHintContext) and to write it (InlineHint buttons).
 */
export const useHintScope = (): HintScope => {
  const chainId = useChainId()
  const { safeAddress } = useSafeInfo()
  const signer = useSigner()
  const wallet = useWallet()
  const signerAddress = signer?.address ?? wallet?.address

  return useMemo(() => ({ chainId, safeAddress, signerAddress }), [chainId, safeAddress, signerAddress])
}
