import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import type { PrivateTxLinkPayload, PrivateTxRecord, PrivateTxStatus, PrivateTxVerification } from '../types'
import { getPrivateTxStatus } from '../utils/status'
import { isPrivateQueueSupportedVersion, stripL2Suffix } from '../utils/version'
import { verifyPrivateTx } from './verifyPrivateTx'

export type SafeStateForVerification = Pick<ExtendedSafeInfo, 'owners' | 'nonce' | 'threshold' | 'version'>

export type PrivateTxEvaluation = {
  verification: PrivateTxVerification
  validSigners: string[]
  status: PrivateTxStatus
  isVersionMismatch: boolean
}

export const IMPORT_ERRORS = {
  invalidLink: 'This link is not a valid private transaction link.',
  noOwnerSignature: 'This link has no valid owner signature.',
  versionMismatch: 'This link was created for a different Safe version. Ask the sender to share it again.',
  unsupportedVersion: 'Private queue requires Safe version 1.3.0 or later.',
  safeUnavailable: 'Could not read this Safe from the network. Check your RPC in Settings and try again.',
} as const

export type ImportVerificationResult = { ok: true; record: PrivateTxRecord } | { ok: false; error: string }

const toOwnerList = (safeState: SafeStateForVerification): string[] => safeState.owners.map(({ value }) => value)

const recordToLinkPayload = (record: PrivateTxRecord, safeVersion: string): PrivateTxLinkPayload => ({
  v: 1,
  chainId: record.chainId,
  safe: record.safeAddress,
  safeVersion,
  tx: record.tx,
  signatures: Object.entries(record.signatures).map(([signer, data]) => ({ signer, data })),
})

/**
 * Verifies a stored record against the given Safe state. The on-chain version selects the EIP-712 domain,
 * so a record whose version differs from it counts no valid signatures.
 */
export const evaluatePrivateTx = (
  record: PrivateTxRecord,
  safeState: SafeStateForVerification,
  historySafeTxHashes: string[] = [],
): PrivateTxEvaluation => {
  const onChainVersion = safeState.version ? stripL2Suffix(safeState.version) : undefined
  const isVersionMismatch = onChainVersion !== stripL2Suffix(record.safeVersion)

  const verification = verifyPrivateTx({
    payload: recordToLinkPayload(record, onChainVersion ?? record.safeVersion),
    owners: toOwnerList(safeState),
    onChainNonce: safeState.nonce,
  })
  const isHashMatch = verification.safeTxHash === record.safeTxHash.toLowerCase()
  const validSigners = !isVersionMismatch && isHashMatch ? verification.validSigners : []

  return {
    verification,
    validSigners,
    isVersionMismatch,
    status: getPrivateTxStatus(record, {
      threshold: safeState.threshold,
      onChainNonce: safeState.nonce,
      validSignerCount: validSigners.length,
      isInHistory: historySafeTxHashes.includes(record.safeTxHash.toLowerCase()),
    }),
  }
}

/**
 * Whether only the signer's signature is missing. An owner executing such a transaction approves it with the
 * execution itself: the SDK adds a pre-validated signature of `msg.sender`, as in the standard execute flow.
 */
export const isLastMissingSigner = (
  { status, validSigners }: Pick<PrivateTxEvaluation, 'status' | 'validSigners'>,
  threshold: number,
  signerAddress: string | undefined,
): boolean =>
  status === 'awaiting-signatures' &&
  !!signerAddress &&
  validSigners.length === threshold - 1 &&
  !validSigners.includes(signerAddress.toLowerCase())

const fail = (error: string): ImportVerificationResult => ({ ok: false, error })

/**
 * Verifies an imported link against the on-chain Safe state and builds the record to store,
 * keeping only the signatures of current owners.
 */
export const verifyImportedPayload = (
  payload: PrivateTxLinkPayload,
  safeState: SafeStateForVerification,
): ImportVerificationResult => {
  if (!isPrivateQueueSupportedVersion(safeState.version)) return fail(IMPORT_ERRORS.unsupportedVersion)

  const version = stripL2Suffix(safeState.version ?? '')
  if (stripL2Suffix(payload.safeVersion) !== version) return fail(IMPORT_ERRORS.versionMismatch)

  const verification = verifyPrivateTx({
    payload: { ...payload, safeVersion: version },
    owners: toOwnerList(safeState),
    onChainNonce: safeState.nonce,
  })
  if (!verification.hasOwnerSignature) return fail(IMPORT_ERRORS.noOwnerSignature)

  const validSigners = new Set(verification.validSigners)
  const signatures = Object.fromEntries(
    payload.signatures
      .map(({ signer, data }) => [signer.toLowerCase(), data] as const)
      .filter(([signer]) => validSigners.has(signer)),
  )

  return {
    ok: true,
    record: {
      chainId: payload.chainId,
      safeAddress: checksumAddress(payload.safe),
      safeVersion: version,
      safeTxHash: verification.safeTxHash,
      tx: payload.tx,
      signatures,
      createdAt: Date.now(),
    },
  }
}
