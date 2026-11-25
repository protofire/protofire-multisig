import { Interface, type Eip1193Provider } from 'ethers'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { OperationType, type MetaTransactionData, type SafeTransaction } from '@safe-global/types-kit'
import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import { sameAddress } from '@safe-global/utils/utils/addresses'
import { getReadOnlyMultiSendCallOnlyContract } from '@/services/contracts/safeContracts'
import { dispatchBatchExecution } from '@/services/tx/tx-sender'
import { toPrivateTxId } from '@/utils/privateTxId'
import type { PrivateTxRecord } from '../types'
import { decodePrivateCalldata } from './decodeCalldata'
import { hasSummaryWarning } from './summaryWarnings'
import { isPrivateQueueSupportedVersion } from '../utils/version'
import { evaluatePrivateTx, type SafeStateForVerification } from './evaluatePrivateTx'
import { buildSafeTxFromRecord, isRecordSignedBy, keepSignatures } from './privateTxActions'

export const MIN_BULK_SIZE = 2

const SAFE_INTERFACE = new Interface([
  'function execTransaction(address to, uint256 value, bytes data, uint8 operation, uint256 safeTxGas, uint256 baseGas, uint256 gasPrice, address gasToken, address refundReceiver, bytes signatures) payable returns (bool success)',
])

export type BulkSafeState = SafeStateForVerification & Pick<ExtendedSafeInfo, 'modules' | 'guard'>

type BulkSelectionInput = {
  records: PrivateTxRecord[]
  safeState: BulkSafeState
  chainId: string
  safeAddress: string
  historySafeTxHashes: string[]
  /** Nonces of the Safe's public queued transactions: one of them may replace or reject a private one */
  publicQueuedNonces: number[]
}

const isLiveRecord = (record: PrivateTxRecord, input: BulkSelectionInput): boolean =>
  record.chainId === input.chainId &&
  sameAddress(record.safeAddress, input.safeAddress) &&
  !input.historySafeTxHashes.includes(record.safeTxHash.toLowerCase())

/** Executable with its valid signatures only, or undefined */
const toExecutable = (record: PrivateTxRecord, { safeState, historySafeTxHashes }: BulkSelectionInput) => {
  const evaluation = evaluatePrivateTx(record, safeState, historySafeTxHashes)
  if (evaluation.isVersionMismatch || evaluation.validSigners.length < safeState.threshold) return

  return keepSignatures(record, evaluation.validSigners)
}

const hasWarning = (record: PrivateTxRecord, { chainId, safeState }: BulkSelectionInput): boolean =>
  hasSummaryWarning({
    tx: record.tx,
    decoded: decodePrivateCalldata(record.tx),
    chainId,
    safeVersion: safeState.version,
  })

// Owners, threshold, modules or guard may change, so later transactions may no longer be valid
const canChangeSafe = (record: PrivateTxRecord, { safeAddress, safeState }: BulkSelectionInput): boolean => {
  const sensitiveTargets = [safeAddress, ...(safeState.modules ?? []).map(({ value }) => value), safeState.guard?.value]
  return record.tx.operation === 1 || sensitiveTargets.some((target) => !!target && sameAddress(record.tx.to, target))
}

/** The only record at the nonce, when no other private or public transaction competes for it */
const getUncontestedRecord = (records: PrivateTxRecord[], nonce: number, input: BulkSelectionInput) => {
  const atNonce = records.filter((record) => record.tx.nonce === nonce)
  const isContested = atNonce.length !== 1 || input.publicQueuedNonces.includes(nonce)
  return isContested || atNonce[0].executionTxHash ? undefined : atNonce[0]
}

const takeRun = (records: PrivateTxRecord[], nonce: number, input: BulkSelectionInput): PrivateTxRecord[] => {
  const record = getUncontestedRecord(records, nonce, input)
  const executable = record && toExecutable(record, input)
  if (!executable || hasWarning(executable, input)) return []
  if (canChangeSafe(executable, input)) return [executable]

  return [executable, ...takeRun(records, nonce + 1, input)]
}

/**
 * The longest run of private transactions, starting at the on-chain nonce, that can be executed together.
 * It stops at any nonce with more than one transaction, a pending execution or a summary warning.
 * Returned records keep only their valid signatures.
 */
export const getBulkExecutableRecords = (input: BulkSelectionInput): PrivateTxRecord[] => {
  // Before 1.3.0 a failed execTransaction does not revert, so later transactions would still run
  if (!isPrivateQueueSupportedVersion(input.safeState.version)) return []

  const liveRecords = input.records.filter((record) => isLiveRecord(record, input))
  const run = takeRun(liveRecords, input.safeState.nonce, input)

  return run.length >= MIN_BULK_SIZE ? run : []
}

/**
 * The live run's records for the frozen run, with their current valid signatures,
 * or undefined when the live run no longer starts with the same transactions.
 */
export const matchFrozenRun = (frozen: PrivateTxRecord[], live: PrivateTxRecord[]): PrivateTxRecord[] | undefined => {
  const prefix = live.slice(0, frozen.length)
  const isSameRun =
    frozen.length >= MIN_BULK_SIZE &&
    prefix.length === frozen.length &&
    prefix.every((record, index) => record.safeTxHash === frozen[index].safeTxHash)
  return isSameRun ? prefix : undefined
}

const assertExecutable = (records: PrivateTxRecord[], threshold: number): void => {
  if (records.length < MIN_BULK_SIZE) throw new Error('Bulk execution needs at least two transactions')

  records.forEach((record, index) => {
    if (index > 0 && record.tx.nonce !== records[index - 1].tx.nonce + 1) {
      throw new Error('Bulk execution needs consecutive nonces')
    }
    const signers = Object.keys(record.signatures)
    // The batch is sent by MultiSendCallOnly, so only off-chain signatures can count
    if (signers.length < threshold || !signers.every((signer) => isRecordSignedBy(record, signer))) {
      throw new Error('Not enough valid signatures to execute')
    }
  })
}

const encodeExecTransaction = (safeTx: SafeTransaction): string => {
  const { to, value, data, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver } = safeTx.data
  return SAFE_INTERFACE.encodeFunctionData('execTransaction', [
    to,
    value,
    data,
    operation,
    safeTxGas,
    baseGas,
    gasPrice,
    gasToken,
    refundReceiver,
    safeTx.encodedSignatures(),
  ])
}

const toMetaTransaction = (safeAddress: string, safeTx: SafeTransaction): MetaTransactionData => ({
  to: safeAddress,
  value: '0',
  data: encodeExecTransaction(safeTx),
  operation: OperationType.Call,
})

/**
 * Executes consecutive private transactions in one on-chain transaction through MultiSendCallOnly.
 */
export const executePrivateTxBatch = async ({
  records,
  provider,
  signerAddress,
  chainId,
  safeAddress,
  safeVersion,
  threshold,
  implementationAddress,
}: {
  records: PrivateTxRecord[]
  provider: Eip1193Provider
  signerAddress: string
  chainId: string
  safeAddress: string
  safeVersion: string
  threshold: number
  implementationAddress?: string
}): Promise<string> => {
  assertExecutable(records, threshold)

  const safeTxs = await Promise.all(records.map(buildSafeTxFromRecord))
  const multiSendTxData = encodeMultiSendData(safeTxs.map((safeTx) => toMetaTransaction(safeAddress, safeTx)))
  const multiSendContract = await getReadOnlyMultiSendCallOnlyContract(safeVersion, chainId, implementationAddress)

  return dispatchBatchExecution(
    records.map((record) => ({ txId: toPrivateTxId(safeAddress, record.safeTxHash) })),
    multiSendContract,
    multiSendTxData as `0x${string}`,
    provider,
    chainId,
    signerAddress,
    safeAddress,
    {},
    records[0].tx.nonce,
  )
}
