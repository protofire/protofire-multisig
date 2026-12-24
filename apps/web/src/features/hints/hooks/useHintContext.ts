import { useMemo } from 'react'
import { useCurrentChain } from '@/hooks/useChains'
import {
  useIsRecoveryLoaded,
  useRecovery,
  useRecoveryDelayModifiersError,
  useRecoveryUnavailable,
} from '@/features/recovery'
import useSafeInfo from '@/hooks/useSafeInfo'
import { useAppSelector } from '@/store'
import { selectAddressBookByChain } from '@/store/addressBookSlice'
import { useDelegatesGetDelegatesV2Query } from '@safe-global/store/gateway/AUTO_GENERATED/delegates'
import { FEATURES } from '@safe-global/utils/utils/chains'
import {
  selectLastInlineShownAt,
  selectLoadingTipShows,
  selectScopeHintStates,
  selectTxCreatedAt,
  selectVisitCount,
  useHintsState,
  useSessionInlineCount,
  useSessionShownHintIds,
} from '../services/hintStorage'
import type { HintContext } from '../types'
import { useHintScope } from './useHintScope'
import { useIsHintsEnabled } from './useIsHintsEnabled'

const KNOWN_FEATURES = new Set<string>(Object.values(FEATURES))

const toFeatures = (features: string[] = []): FEATURES[] =>
  features.filter((feature): feature is FEATURES => KNOWN_FEATURES.has(feature))

const useProposersCount = (chainId: string, safeAddress: string, shouldFetch: boolean): number | undefined => {
  const { data } = useDelegatesGetDelegatesV2Query({ chainId, safe: safeAddress }, { skip: !shouldFetch })
  return shouldFetch ? data?.results.length : undefined
}

// Local address book only: no network requests
const useAddressBookCount = (chainId: string): number =>
  useAppSelector((state) => Object.keys(selectAddressBookByChain(state, chainId)).length)

// Reads the app-wide recovery store only: no network requests
const useRecoverySignals = () => {
  const [recovery] = useRecovery()
  const isRecoveryLoaded = useIsRecoveryLoaded()
  const isUnavailable = useRecoveryUnavailable()
  // Finding the Delay Modifiers failed, so it is unknown whether the Safe has recovery
  const delayModifiersError = useRecoveryDelayModifiersError()

  return {
    isRecoveryLoaded,
    isRecoveryUnavailable: isUnavailable || !!delayModifiersError,
    recoveryModulesCount: recovery?.length,
  }
}

/**
 * Collects everything the hint rules need: chain flags, Safe setup, proposers,
 * the connected signer, recovery, local behaviour signals and the stored fatigue state.
 * Works without a loaded Safe (e.g. on the Safe creation screen) — Safe fields are then empty.
 */
export const useHintContext = (): HintContext => {
  const scope = useHintScope()
  const { chainId, safeAddress, signerAddress } = scope
  const chain = useCurrentChain()
  const { safe, safeLoaded } = useSafeInfo()
  const isHintsEnabled = useIsHintsEnabled()

  const enabledFeatures = useMemo(() => toFeatures(chain?.features), [chain?.features])
  const shouldFetchProposers =
    isHintsEnabled === true && safeLoaded && !!safeAddress && enabledFeatures.includes(FEATURES.PROPOSERS)

  const proposersCount = useProposersCount(chainId, safeAddress, shouldFetchProposers)
  const addressBookCount = useAddressBookCount(chainId)
  const { isRecoveryLoaded, isRecoveryUnavailable, recoveryModulesCount } = useRecoverySignals()
  const storage = useHintsState()
  const sessionInlineCount = useSessionInlineCount()
  const sessionShownHintIds = useSessionShownHintIds()

  const txCreatedAt = selectTxCreatedAt(storage, chainId, safeAddress)
  const hintStates = selectScopeHintStates(storage, scope)
  const loadingTipShows = selectLoadingTipShows(storage, chainId, safeAddress)
  const visitCount = safeAddress ? selectVisitCount(storage, chainId, safeAddress) : undefined
  const lastInlineShownAt = selectLastInlineShownAt(storage)
  const threshold = safeLoaded ? safe.threshold : 0
  const ownersCount = safeLoaded ? safe.owners.length : 0

  return useMemo(
    () => ({
      chainId,
      enabledFeatures,
      threshold,
      ownersCount,
      proposersCount,
      signerAddress,
      txCreatedAt,
      addressBookCount,
      isRecoveryLoaded,
      isRecoveryUnavailable,
      recoveryModulesCount,
      hintStates,
      loadingTipShows,
      visitCount,
      lastInlineShownAt,
      sessionInlineCount,
      sessionShownHintIds,
      now: Date.now(),
    }),
    [
      chainId,
      enabledFeatures,
      threshold,
      ownersCount,
      proposersCount,
      signerAddress,
      txCreatedAt,
      addressBookCount,
      isRecoveryLoaded,
      isRecoveryUnavailable,
      recoveryModulesCount,
      hintStates,
      loadingTipShows,
      visitCount,
      lastInlineShownAt,
      sessionInlineCount,
      sessionShownHintIds,
    ],
  )
}
