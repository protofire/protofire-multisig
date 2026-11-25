import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import useAsync, { type AsyncResult } from '@safe-global/utils/hooks/useAsync'
import { useWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import useChainId from '@/hooks/useChainId'
import useIntervalCounter from '@/hooks/useIntervalCounter'
import { readSafeInfoFromChain } from '../services/readSafeInfoFromChain'

/**
 * Reads owners, threshold, nonce and version of a Safe directly from the chain
 * through the read-only provider, which uses the custom RPC when one is set.
 */
export const useOnChainSafeState = (
  chainId?: string,
  safeAddress?: string,
  pollingInterval?: number,
): AsyncResult<ExtendedSafeInfo> => {
  const web3ReadOnly = useWeb3ReadOnly()
  const currentChainId = useChainId()
  const canRead = !!web3ReadOnly && !!chainId && !!safeAddress && chainId === currentChainId
  const [pollCount] = useIntervalCounter(pollingInterval ?? 0, canRead && !!pollingInterval)
  const key = canRead ? `${chainId}:${safeAddress}` : undefined

  const [result, error, loading] = useAsync<{ key: string; info: ExtendedSafeInfo }>(
    () => {
      if (!canRead || !key) return
      return readSafeInfoFromChain(web3ReadOnly, chainId, safeAddress).then((info) => ({ key, info }))
    },
    // pollCount re-triggers the read on every polling tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canRead, key, web3ReadOnly, chainId, safeAddress, pollCount],
    false,
  )

  // Stale data is kept between polls of the same Safe only
  return [result?.key === key ? result?.info : undefined, error, loading]
}
