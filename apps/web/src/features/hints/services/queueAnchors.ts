import type { TransactionQueuedItem } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { isMultisigExecutionInfo, isTxQueued } from '@/utils/transaction-guards'
import type { Hint } from '../types'

// The queue items an inline hint may be rendered on, so each hint shows on one item only
export type QueueHintAnchors = {
  awaitingSignaturesTxId?: string
  firstQueuedTxId?: string
}

export type QueueHints = {
  awaitingSignaturesHint?: Hint
  queueHint?: Hint
}

const isAwaitingSignatures = ({ transaction }: TransactionQueuedItem): boolean =>
  isTxQueued(transaction.txStatus) &&
  isMultisigExecutionInfo(transaction.executionInfo) &&
  transaction.executionInfo.confirmationsSubmitted < transaction.executionInfo.confirmationsRequired

export const getQueueHintAnchors = (items: TransactionQueuedItem[] = []): QueueHintAnchors => ({
  awaitingSignaturesTxId: items.find(isAwaitingSignatures)?.transaction.id,
  firstQueuedTxId: items.find(({ transaction }) => isTxQueued(transaction.txStatus))?.transaction.id,
})

export const isQueueHintAnchor = (txId: string, anchors: QueueHintAnchors): boolean =>
  txId === anchors.awaitingSignaturesTxId || txId === anchors.firstQueuedTxId

/**
 * Picks at most one inline hint for the whole queue: the highest-priority hint that has an anchor item.
 * Returns it only for the item it is anchored to.
 */
export const pickQueueHint = (txId: string, anchors: QueueHintAnchors, hints: QueueHints): Hint | undefined => {
  const candidates = [
    { hint: hints.awaitingSignaturesHint, anchorTxId: anchors.awaitingSignaturesTxId },
    { hint: hints.queueHint, anchorTxId: anchors.firstQueuedTxId },
  ].filter((candidate): candidate is { hint: Hint; anchorTxId: string } => !!candidate.hint && !!candidate.anchorTxId)

  const best = candidates.reduce<(typeof candidates)[number] | undefined>(
    (top, candidate) => (!top || candidate.hint.priority > top.hint.priority ? candidate : top),
    undefined,
  )

  return best?.anchorTxId === txId ? best.hint : undefined
}
