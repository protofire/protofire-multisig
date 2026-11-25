import { useCallback, useMemo, useState } from 'react'
import type { AddressInfo } from '@safe-global/store/gateway/AUTO_GENERATED/safes'
import useAsync from '@safe-global/utils/hooks/useAsync'
import { useSafeShield } from '@/features/safe-shield/SafeShieldContext'
import useIsSafeOwner from '@/hooks/useIsSafeOwner'
import { useSigner } from '@/hooks/wallets/useWallet'
import { useCurrentChain } from '@/hooks/useChains'
import { isHederaChain } from '@/utils/hedera'
import { isOwner } from '@/utils/transaction-guards'
import { getSmartContractWalletStatus } from '@/utils/wallets'

type EoaCheck = { isEoa: boolean | undefined; eoaCheckError: Error | undefined; retryEoaCheck: () => void }

const UNKNOWN_WALLET_TYPE = 'The wallet type could not be determined'

const checkIsEoa = async (chainId: string, address: string): Promise<boolean> => {
  const status = await getSmartContractWalletStatus(chainId, address)
  if (status === 'unknown') throw new Error(UNKNOWN_WALLET_TYPE)
  return status === 'eoa'
}

const useIsEoaSigner = (): EoaCheck => {
  const signer = useSigner()
  const isHedera = isHederaChain(useCurrentChain())
  const shouldCheckCode = !!signer && !signer.isSafe && !isHedera
  const [attempt, setAttempt] = useState(0)

  const checkTarget = useMemo(
    () => (shouldCheckCode ? { chainId: signer.chainId, address: signer.address, attempt } : undefined),
    [shouldCheckCode, signer?.chainId, signer?.address, attempt],
  )

  const [isCodeEoa, error] = useAsync(
    () => (checkTarget ? checkIsEoa(checkTarget.chainId, checkTarget.address) : undefined),
    [checkTarget],
  )
  const retryEoaCheck = useCallback(() => setAttempt((prev) => prev + 1), [])

  if (isHedera || signer?.isSafe) return { isEoa: false, eoaCheckError: undefined, retryEoaCheck }
  return { isEoa: error ? undefined : isCodeEoa, eoaCheckError: error, retryEoaCheck }
}

/**
 * Common gate for signing and executing private transactions: a connected EOA owner
 * that confirmed the Safe Shield risk when required. Pass `owners` to check against a
 * specific owner list (e.g. read on-chain) instead of the loaded Safe info.
 */
export const usePrivateSignerGate = (owners?: AddressInfo[]) => {
  const signer = useSigner()
  const isSafeInfoOwner = useIsSafeOwner()
  const { isEoa, eoaCheckError, retryEoaCheck } = useIsEoaSigner()
  const { needsRiskConfirmation, isRiskConfirmed, safeAnalysis } = useSafeShield()

  const isSignerOwner = owners ? isOwner(owners, signer?.address) : isSafeInfoOwner
  const canAct = !!signer?.provider && isSignerOwner && isEoa === true && (!needsRiskConfirmation || isRiskConfirmed)

  return {
    signer,
    isOwner: isSignerOwner,
    isEoa,
    eoaCheckError,
    retryEoaCheck,
    canAct,
    needsRiskConfirmation,
    safeAnalysis,
  }
}

export type PrivateSignerGate = ReturnType<typeof usePrivateSignerGate>
