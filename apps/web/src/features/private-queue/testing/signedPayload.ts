import type { Wallet } from 'ethers'
import { computeSafeTxHash } from '../services/verifyPrivateTx'
import type { PrivateSafeTxData, PrivateTxLinkPayload, PrivateTxRecord } from '../types'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

export const buildPrivateTxData = (overrides: Partial<PrivateSafeTxData> = {}): PrivateSafeTxData => ({
  to: '0x1111111111111111111111111111111111111111',
  value: '1000000000000000000',
  data: '0x',
  operation: 0,
  safeTxGas: '0',
  baseGas: '0',
  gasPrice: '0',
  gasToken: ZERO_ADDRESS,
  refundReceiver: ZERO_ADDRESS,
  nonce: 0,
  ...overrides,
})

/**
 * Builds a link payload with real EIP-712 signatures (v = 27/28) of the given wallets.
 */
export const buildSignedPayload = ({
  chainId,
  safe,
  safeVersion,
  tx,
  signers,
}: {
  chainId: string
  safe: string
  safeVersion: string
  tx: PrivateSafeTxData
  signers: Wallet[]
}): PrivateTxLinkPayload => {
  const safeTxHash = computeSafeTxHash({ chainId, safe, safeVersion, tx })
  return {
    v: 1,
    chainId,
    safe,
    safeVersion,
    tx,
    signatures: signers.map((wallet) => ({
      signer: wallet.address,
      data: wallet.signingKey.sign(safeTxHash).serialized,
    })),
  }
}

export const payloadToRecord = (payload: PrivateTxLinkPayload, createdAt = 0): PrivateTxRecord => ({
  chainId: payload.chainId,
  safeAddress: payload.safe,
  safeVersion: payload.safeVersion,
  safeTxHash: computeSafeTxHash(payload),
  tx: payload.tx,
  signatures: Object.fromEntries(payload.signatures.map(({ signer, data }) => [signer.toLowerCase(), data])),
  createdAt,
})
