import type { PrivateQueueContract } from './contract'
import { readSafeInfoFromChain } from './services/readSafeInfoFromChain'
import { decodeDraftBatchCalls } from './services/draftBatch'
import {
  buildSafeTxFromRecord,
  executePrivateTx,
  recordFromSafeTx,
  recordToPayload,
  signPrivateTx,
} from './services/privateTxActions'
import PrivateTxReview from './components/PrivateTxReview'
import PrivateTxSummary from './components/PrivateTxSummary'
import ShareLinkDialog from './components/ShareLinkDialog'
import ExecuteChecklist from './components/ExecuteChecklist'
import PrivateQueueSection from './components/PrivateQueueSection'
import PrivateTxDetails from './components/PrivateTxDetails'
import ImportPrivateTx from './components/ImportPrivateTx'
import PrivateQueueSettings from './components/PrivateQueueSettings'

const feature: PrivateQueueContract = {
  readSafeInfoFromChain,
  recordFromSafeTx,
  recordToPayload,
  buildSafeTxFromRecord,
  signPrivateTx,
  executePrivateTx,
  decodeDraftBatchCalls,
  PrivateTxReview,
  PrivateTxSummary,
  ShareLinkDialog,
  ExecuteChecklist,
  PrivateQueueSection,
  PrivateTxDetails,
  ImportPrivateTx,
  PrivateQueueSettings,
}

export default feature
