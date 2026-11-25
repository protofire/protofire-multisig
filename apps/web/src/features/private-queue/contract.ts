import type { ComponentType } from 'react'
import type { SubmitCallback } from '@/components/tx-flow/TxFlow'
import type { readSafeInfoFromChain } from './services/readSafeInfoFromChain'
import type { decodeDraftBatchCalls } from './services/draftBatch'
import type {
  buildSafeTxFromRecord,
  executePrivateTx,
  recordFromSafeTx,
  recordToPayload,
  signPrivateTx,
} from './services/privateTxActions'
import type { PrivateSafeTxData, PrivateTxRecord } from './types'

/**
 * PrivateQueue Feature Contract - flat structure, no hooks (hooks are exported from index.ts).
 */
export interface PrivateQueueContract {
  readSafeInfoFromChain: typeof readSafeInfoFromChain
  recordFromSafeTx: typeof recordFromSafeTx
  recordToPayload: typeof recordToPayload
  buildSafeTxFromRecord: typeof buildSafeTxFromRecord
  signPrivateTx: typeof signPrivateTx
  executePrivateTx: typeof executePrivateTx
  decodeDraftBatchCalls: typeof decodeDraftBatchCalls
  PrivateTxReview: ComponentType<{ onSubmit: SubmitCallback }>
  PrivateTxSummary: ComponentType<{ tx: PrivateSafeTxData; chainId: string; safeVersion?: string | null }>
  ShareLinkDialog: ComponentType<{ record: PrivateTxRecord; open: boolean; onClose: () => void }>
  ExecuteChecklist: ComponentType<{ chainId: string; onChange: (isReady: boolean) => void }>
  PrivateQueueSection: ComponentType
  PrivateTxDetails: ComponentType
  ImportPrivateTx: ComponentType
  PrivateQueueSettings: ComponentType
}
