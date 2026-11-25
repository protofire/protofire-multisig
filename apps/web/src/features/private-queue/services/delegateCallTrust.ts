import { getMultiSendCallOnlyDeployments, getMultiSendDeployments } from '@safe-global/safe-deployments'
import type { SafeVersion } from '@safe-global/types-kit'
import { hasMatchingDeployment } from '@safe-global/utils/services/contracts/deployments'
import type { DecodedCall, PrivateSafeTxData } from '../types'
import { stripL2Suffix } from '../utils/version'

const SAFE_VERSIONS: readonly SafeVersion[] = ['1.0.0', '1.1.1', '1.2.0', '1.3.0', '1.4.1']

const toSafeVersion = (safeVersion?: string | null): SafeVersion | undefined => {
  const version = safeVersion ? stripL2Suffix(safeVersion) : undefined
  return SAFE_VERSIONS.find((known) => known === version)
}

const isOfficialMultiSend = (to: string, chainId: string, version: SafeVersion): boolean =>
  hasMatchingDeployment(getMultiSendCallOnlyDeployments, to, chainId, [version]) ||
  hasMatchingDeployment(getMultiSendDeployments, to, chainId, [version])

/** A decoded batch is only executed as a Safe batch when delegate-called on an official MultiSend deployment. */
export const isOfficialMultiSendBatch = ({
  tx,
  chainId,
  safeVersion,
}: {
  tx: Pick<PrivateSafeTxData, 'to' | 'operation'>
  chainId: string
  safeVersion?: string | null
}): boolean => {
  const version = toSafeVersion(safeVersion)
  return tx.operation === 1 && !!version && isOfficialMultiSend(tx.to, chainId, version)
}

export const hasReencodeMismatch = (decoded: DecodedCall): boolean => {
  switch (decoded.kind) {
    case 'call':
      return !decoded.reencodeMatches
    case 'multisend':
      return !decoded.reencodeMatches || decoded.calls.some((call) => hasReencodeMismatch(call.decoded))
    default:
      return false
  }
}

const hasInnerDelegateCall = (decoded: DecodedCall): boolean =>
  decoded.kind === 'multisend' &&
  decoded.calls.some((call) => call.operation === 1 || hasInnerDelegateCall(call.decoded))

/**
 * A delegate call is trusted only when it targets an official MultiSend(CallOnly) deployment of the
 * Safe's version on this chain, re-encodes exactly and contains no inner delegate call.
 */
export const isTrustedDelegateCall = ({
  tx,
  decoded,
  chainId,
  safeVersion,
}: {
  tx: Pick<PrivateSafeTxData, 'to' | 'operation'>
  decoded: DecodedCall
  chainId: string
  safeVersion?: string | null
}): boolean => {
  const version = toSafeVersion(safeVersion)
  if (tx.operation !== 1 || decoded.kind !== 'multisend' || !version) return false
  if (hasReencodeMismatch(decoded) || hasInnerDelegateCall(decoded)) return false
  return isOfficialMultiSendBatch({ tx, chainId, safeVersion })
}
