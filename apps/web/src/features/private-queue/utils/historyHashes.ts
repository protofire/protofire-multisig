import type { TransactionItemPage, TransactionQueuedItem } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { isMultisigExecutionInfo, isTransactionListItem } from '@/utils/transaction-guards'
import { getSafeTxHashFromTxId } from '@/utils/transactions'

/** Lowercase safeTxHashes of the Safe's multisig transactions among the given gateway tx ids. */
export const getMultisigSafeTxHashes = (txIds: string[], safeAddress: string): string[] =>
  txIds
    .filter((txId) => txId.toLowerCase().startsWith(`multisig_${safeAddress.toLowerCase()}_`))
    .map((txId) => getSafeTxHashFromTxId(txId)?.toLowerCase())
    .filter((hash): hash is string => !!hash)

/**
 * The gateway history lists a multisig transaction only once it is executed on-chain.
 * A safeTxHash covers the chain and the Safe, so a history of another Safe or chain never matches.
 */
export const getHistorySafeTxHashes = (history: TransactionItemPage | undefined, safeAddress: string): string[] =>
  getMultisigSafeTxHashes(
    (history?.results ?? []).filter(isTransactionListItem).map(({ transaction }) => transaction.id),
    safeAddress,
  )

/** Nonces of the Safe's multisig transactions in the public gateway queue. */
export const getQueuedMultisigNonces = (items: TransactionQueuedItem[] | undefined, safeAddress: string): number[] =>
  (items ?? [])
    .map(({ transaction }) => transaction)
    .filter(({ id }) => getMultisigSafeTxHashes([id], safeAddress).length > 0)
    .map(({ executionInfo }) => executionInfo)
    .filter(isMultisigExecutionInfo)
    .map(({ nonce }) => nonce)
