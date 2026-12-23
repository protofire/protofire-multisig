import type HintsDebugPanel from './components/HintsDebugPanel'
import type LoadingTipSlot from './components/LoadingTipSlot'
import type QueueTxHint from './components/QueueTxHint'

// Hooks are exported from index.ts, not here.
export interface HintsContract {
  HintsDebugPanel: typeof HintsDebugPanel
  LoadingTipSlot: typeof LoadingTipSlot
  QueueTxHint: typeof QueueTxHint
}
