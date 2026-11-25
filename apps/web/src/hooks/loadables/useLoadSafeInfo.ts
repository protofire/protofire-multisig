import { selectUndeployedSafe } from '@/features/counterfactual/store'
import { CounterfactualFeature } from '@/features/counterfactual'
import { useLoadFeature } from '@/features/__core__'
import { PrivateQueueFeature, usePrivateQueueModeFor } from '@/features/private-queue'
import { useWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { useAppSelector } from '@/store'
import { useEffect, useMemo } from 'react'
import { useSafesGetSafeV1Query } from '@safe-global/store/gateway/AUTO_GENERATED/safes'
import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import useAsync, { type AsyncResult } from '@safe-global/utils/hooks/useAsync'
import useChainId from '../useChainId'
import useIntervalCounter from '../useIntervalCounter'
import useSafeInfo from '../useSafeInfo'
import { Errors, logError } from '@/services/exceptions'
import { POLLING_INTERVAL } from '@/config/constants'
import { useCurrentChain } from '../useChains'
import { useSafeAddressFromUrl } from '../useSafeAddressFromUrl'
import { sameAddress } from '@safe-global/utils/utils/addresses'

const useLoadSafeInfo = (): AsyncResult<ExtendedSafeInfo> => {
  const address = useSafeAddressFromUrl()
  const chainId = useChainId()
  const chain = useCurrentChain()
  const { safe } = useSafeInfo()
  const isStoredSafeValid = safe.chainId === chainId && safe.address.value === address
  const cache = isStoredSafeValid ? safe : undefined
  const undeployedSafe = useAppSelector((state) => selectUndeployedSafe(state, chainId, address))
  const { getUndeployedSafeInfo, $isReady } = useLoadFeature(CounterfactualFeature)

  const [undeployedData, undeployedError] = useAsync<ExtendedSafeInfo | undefined>(async () => {
    if (!undeployedSafe || !chain || !$isReady) return
    /**
     * This is the one place where we can't check for `safe.deployed` as we want to update that value
     * when the local storage is cleared, so we have to check undeployedSafe
     */
    return getUndeployedSafeInfo(undeployedSafe, address, chain)
  }, [undeployedSafe, address, chain, $isReady, getUndeployedSafeInfo])

  const {
    currentData: cgwData,
    error: cgwError,
    isLoading: cgwLoading,
  } = useSafesGetSafeV1Query(
    { chainId: chainId || '', safeAddress: address || '' },
    {
      skip: !chainId || !address,
      pollingInterval: POLLING_INTERVAL,
    },
  )

  const privateQueueMode = usePrivateQueueModeFor(chainId, address)
  const web3ReadOnly = useWeb3ReadOnly()
  const { readSafeInfoFromChain, $isReady: isPrivateQueueReady } = useLoadFeature(PrivateQueueFeature)
  const shouldReadFromChain = !!cgwError && privateQueueMode === 'links'
  const canReadFromChain = shouldReadFromChain && isPrivateQueueReady && !!web3ReadOnly
  const [rpcPollCount] = useIntervalCounter(POLLING_INTERVAL, canReadFromChain)

  const [rpcData, rpcError] = useAsync<ExtendedSafeInfo | undefined>(
    async () => {
      if (!canReadFromChain || !chainId || !address) return
      return readSafeInfoFromChain(web3ReadOnly, chainId, address)
    },
    // rpcPollCount re-triggers the read on every polling tick
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canReadFromChain, web3ReadOnly, chainId, address, readSafeInfoFromChain, rpcPollCount],
    false,
  )

  const cgwDataWithDeployed = cgwData ? { ...cgwData, deployed: true } : undefined

  // Log errors
  useEffect(() => {
    if (cgwError) {
      logError(Errors._600, 'message' in cgwError ? String(cgwError.message) : 'Failed to load safe info')
    }
  }, [cgwError])

  // Return stored SafeInfo between polls
  // rpcData is kept between reads, so it may still belong to the previous Safe or chain
  const isRpcDataCurrent = !!rpcData && rpcData.chainId === chainId && sameAddress(rpcData.address.value, address)
  const fallbackData = canReadFromChain && isRpcDataCurrent ? rpcData : undefined
  const isFallbackPending = canReadFromChain && !isRpcDataCurrent && !rpcError
  const safeData = fallbackData ?? cgwDataWithDeployed ?? undeployedData ?? cache
  // Convert RTK Query error to standard Error for AsyncResult compatibility
  const error = useMemo(() => {
    if (cgwError && (fallbackData || isFallbackPending)) return undefined
    if (cgwError) {
      const errorMessage =
        'message' in cgwError
          ? String(cgwError.message)
          : 'status' in cgwError
            ? `Error ${cgwError.status}`
            : 'Failed to load safe info'
      return new Error(errorMessage)
    }
    return undeployedSafe ? undeployedError : undefined
  }, [cgwError, fallbackData, isFallbackPending, undeployedSafe, undeployedError])

  const loading = fallbackData ? false : isFallbackPending || cgwLoading

  return useMemo(() => [safeData, error, loading], [safeData, error, loading])
}

export default useLoadSafeInfo
