import type { PrivateTxRecord, PrivateTxStatus } from '../types'

export type PrivateTxStatusContext = {
  threshold: number
  onChainNonce: number
  validSignerCount: number
  isInHistory?: boolean
}

export const PRIVATE_TX_STATUS_LABELS: Record<PrivateTxStatus, string> = {
  'awaiting-signatures': 'Awaiting signatures',
  ready: 'Ready to execute',
  'future-nonce': 'Future nonce',
  executed: 'Executed',
  outdated: 'Outdated',
}

export const getPrivateTxStatus = (
  record: PrivateTxRecord,
  { threshold, onChainNonce, validSignerCount, isInHistory }: PrivateTxStatusContext,
): PrivateTxStatus => {
  const { nonce } = record.tx
  if (isInHistory) return 'executed'
  if (record.executionTxHash && onChainNonce > nonce) return 'executed'
  if (nonce < onChainNonce) return 'outdated'
  if (nonce > onChainNonce) return 'future-nonce'
  return validSignerCount >= threshold ? 'ready' : 'awaiting-signatures'
}
