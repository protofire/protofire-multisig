import type { Eip1193Provider } from 'ethers'
import { EthSafeSignature } from '@safe-global/protocol-kit'
import type { SafeTransaction, SafeTransactionData } from '@safe-global/types-kit'
import { createTx, dispatchTxExecution, dispatchTxSigning } from '@/services/tx/tx-sender'
import { getAndValidateSafeSDK } from '@/services/tx/tx-sender/sdk'
import type { PrivateSafeTxData, PrivateTxLinkPayload, PrivateTxRecord } from '../types'
import { toPrivateTxId } from '@/utils/privateTxId'
import { computeSafeTxHash, recoverSafeSigner } from './verifyPrivateTx'
import { stripL2Suffix } from '../utils/version'

export { stripL2Suffix }

const toDecimal = (value: string | number | bigint): string => BigInt(value).toString()

export const toPrivateTxData = (data: SafeTransactionData): PrivateSafeTxData => ({
  to: data.to,
  value: toDecimal(data.value),
  data: data.data,
  operation: data.operation === 1 ? 1 : 0,
  safeTxGas: toDecimal(data.safeTxGas),
  baseGas: toDecimal(data.baseGas),
  gasPrice: toDecimal(data.gasPrice),
  gasToken: data.gasToken,
  refundReceiver: data.refundReceiver,
  nonce: Number(data.nonce),
})

export const recordFromSafeTx = ({
  safeTx,
  chainId,
  safeAddress,
  safeVersion,
}: {
  safeTx: SafeTransaction
  chainId: string
  safeAddress: string
  safeVersion: string
}): PrivateTxRecord => {
  const tx = toPrivateTxData(safeTx.data)
  const version = stripL2Suffix(safeVersion)
  const signatures = Object.fromEntries(
    Array.from(safeTx.signatures.values()).map(({ signer, data }) => [signer.toLowerCase(), data]),
  )

  return {
    chainId,
    safeAddress,
    safeVersion: version,
    safeTxHash: computeSafeTxHash({ chainId, safe: safeAddress, safeVersion: version, tx }),
    tx,
    signatures,
    createdAt: Date.now(),
  }
}

export const recordToPayload = (record: PrivateTxRecord): PrivateTxLinkPayload => ({
  v: 1,
  chainId: record.chainId,
  safe: record.safeAddress,
  safeVersion: record.safeVersion,
  tx: record.tx,
  signatures: Object.entries(record.signatures).map(([signer, data]) => ({ signer, data })),
})

/** Keeps only the signatures of the given signers, e.g. the valid signatures of current owners. */
export const keepSignatures = (record: PrivateTxRecord, signers: string[]): PrivateTxRecord => ({
  ...record,
  signatures: Object.fromEntries(Object.entries(record.signatures).filter(([signer]) => signers.includes(signer))),
})

export const isRecordSignedBy = (record: PrivateTxRecord, signerAddress: string): boolean => {
  const signer = signerAddress.toLowerCase()
  const signature = record.signatures[signer]
  return !!signature && recoverSafeSigner(record.safeTxHash, signature)?.toLowerCase() === signer
}

export const buildSafeTxFromRecord = async (record: PrivateTxRecord): Promise<SafeTransaction> => {
  const { nonce, ...txParams } = record.tx
  const safeTx = await createTx(txParams, nonce)

  Object.entries(record.signatures).forEach(([signer, data]) => {
    safeTx.addSignature(new EthSafeSignature(signer, data))
  })

  const safeTxHash = await getAndValidateSafeSDK().getTransactionHash(safeTx)
  if (safeTxHash.toLowerCase() !== record.safeTxHash.toLowerCase()) {
    throw new Error('Private transaction hash mismatch')
  }

  return safeTx
}

export const signPrivateTx = ({
  safeTx,
  provider,
}: {
  safeTx: SafeTransaction
  provider: Eip1193Provider
}): Promise<SafeTransaction> => dispatchTxSigning(safeTx, provider)

export const executePrivateTx = async ({
  record,
  provider,
  signerAddress,
}: {
  record: PrivateTxRecord
  provider: Eip1193Provider
  signerAddress: string
}): Promise<string> => {
  const safeTx = await buildSafeTxFromRecord(record)

  return dispatchTxExecution(
    record.chainId,
    safeTx,
    {},
    toPrivateTxId(record.safeAddress, record.safeTxHash),
    provider,
    signerAddress,
    record.safeAddress,
    false,
  )
}
