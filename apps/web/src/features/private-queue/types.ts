export const PRIVATE_QUEUE_MODES = ['off', 'links'] as const
export type PrivateQueueMode = (typeof PRIVATE_QUEUE_MODES)[number]
export type PrivateSafeTxData = {
  to: string
  value: string
  data: string
  operation: 0 | 1
  safeTxGas: string
  baseGas: string
  gasPrice: string
  gasToken: string
  refundReceiver: string
  nonce: number
}
export type PrivateTxSignature = { signer: string; data: string }
export type PrivateTxLinkPayload = {
  v: 1
  chainId: string
  safe: string
  safeVersion: string
  tx: PrivateSafeTxData
  signatures: PrivateTxSignature[]
}
export type PrivateTxRecord = {
  chainId: string
  safeAddress: string
  safeVersion: string
  safeTxHash: string // lowercase 0x…
  tx: PrivateSafeTxData
  signatures: Record<string, string> // lowercase signer → 0x…65 bytes
  createdAt: number
  executionTxHash?: string
  localId?: string // opaque random id used in routes instead of the safeTxHash
}
export type PrivateTxStatus = 'awaiting-signatures' | 'ready' | 'future-nonce' | 'executed' | 'outdated'
export type SignatureCheck =
  | { signer: string; valid: true }
  | { signer: string; valid: false; reason: 'bad-signature' | 'not-owner' | 'unsupported-type' }
export type PrivateTxVerification = {
  safeTxHash: string
  signatureChecks: SignatureCheck[]
  validSigners: string[] // lowercase, only current owners
  nonceStatus: 'current' | 'future' | 'outdated'
  hasOwnerSignature: boolean // at least one valid owner signature
}
export type DecodedParam = { name: string; type: string; value: string }
export type DecodedCall =
  | { kind: 'native-transfer' }
  | { kind: 'call'; method: string; params: DecodedParam[]; reencodeMatches: boolean }
  | {
      kind: 'multisend'
      calls: Array<{ to: string; value: string; operation: 0 | 1; decoded: DecodedCall }>
      reencodeMatches: boolean
    }
  | { kind: 'unknown'; selector: string }
