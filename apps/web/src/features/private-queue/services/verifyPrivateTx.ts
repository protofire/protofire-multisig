import { getBytes, hashMessage, recoverAddress } from 'ethers'
import { calculateSafeTransactionHash } from '@safe-global/protocol-kit/dist/src/utils'
import type { PrivateTxLinkPayload, PrivateTxVerification, SignatureCheck } from '../types'

type SignatureKind = 'eip712' | 'eth-sign' | 'unsupported' | 'invalid'

const SIGNATURE_PATTERN = /^0x[0-9a-fA-F]{130}$/
const ETH_SIGN_V_OFFSET = 4

const SIGNATURE_KIND_BY_V: Record<number, SignatureKind> = {
  0: 'unsupported',
  1: 'unsupported',
  27: 'eip712',
  28: 'eip712',
  31: 'eth-sign',
  32: 'eth-sign',
}

const getV = (signature: string): number => parseInt(signature.slice(-2), 16)

const withV = (signature: string, v: number): string => `${signature.slice(0, -2)}${v.toString(16).padStart(2, '0')}`

const getSignatureKind = (signature: string): SignatureKind =>
  SIGNATURE_PATTERN.test(signature) ? (SIGNATURE_KIND_BY_V[getV(signature)] ?? 'invalid') : 'invalid'

const recoverByKind = (safeTxHash: string, signature: string, kind: SignatureKind): string | undefined => {
  if (kind === 'eip712') {
    return recoverAddress(safeTxHash, signature)
  }
  if (kind === 'eth-sign') {
    return recoverAddress(hashMessage(getBytes(safeTxHash)), withV(signature, getV(signature) - ETH_SIGN_V_OFFSET))
  }
  return undefined
}

export const computeSafeTxHash = (
  payload: Pick<PrivateTxLinkPayload, 'chainId' | 'safe' | 'safeVersion' | 'tx'>,
): string =>
  calculateSafeTransactionHash(payload.safe, payload.tx, payload.safeVersion, BigInt(payload.chainId)).toLowerCase()

export const recoverSafeSigner = (safeTxHash: string, signature: string): string | undefined => {
  try {
    return recoverByKind(safeTxHash, signature, getSignatureKind(signature))
  } catch {
    return undefined
  }
}

const checkSignature = (
  safeTxHash: string,
  signer: string,
  signature: string,
  owners: ReadonlySet<string>,
): SignatureCheck => {
  if (getSignatureKind(signature) === 'unsupported') {
    return { signer, valid: false, reason: 'unsupported-type' }
  }
  const recovered = recoverSafeSigner(safeTxHash, signature)?.toLowerCase()
  if (!recovered || recovered !== signer.toLowerCase()) {
    return { signer, valid: false, reason: 'bad-signature' }
  }
  if (!owners.has(recovered)) {
    return { signer, valid: false, reason: 'not-owner' }
  }
  return { signer, valid: true }
}

const getNonceStatus = (nonce: number, onChainNonce: number): PrivateTxVerification['nonceStatus'] => {
  if (nonce === onChainNonce) return 'current'
  return nonce > onChainNonce ? 'future' : 'outdated'
}

export const verifyPrivateTx = ({
  payload,
  owners,
  onChainNonce,
}: {
  payload: PrivateTxLinkPayload
  owners: string[]
  onChainNonce: number
}): PrivateTxVerification => {
  const safeTxHash = computeSafeTxHash(payload)
  const ownerSet = new Set(owners.map((owner) => owner.toLowerCase()))

  const signatureChecks = payload.signatures.map(({ signer, data }) =>
    checkSignature(safeTxHash, signer, data, ownerSet),
  )

  const validSigners = Array.from(
    new Set(signatureChecks.filter((check) => check.valid).map((check) => check.signer.toLowerCase())),
  )

  return {
    safeTxHash,
    signatureChecks,
    validSigners,
    nonceStatus: getNonceStatus(payload.tx.nonce, onChainNonce),
    hasOwnerSignature: validSigners.length > 0,
  }
}
