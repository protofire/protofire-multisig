import { useContext, useMemo, type ReactElement } from 'react'
import { useRouter } from 'next/router'
import { TxModalContext } from '@/components/tx-flow'
import { AppRoutes } from '@/config/routes'
import { useAppSelector } from '@/store'
import { selectQueuedTransactions } from '@/store/txQueueSlice'
import { useHint } from '../../hooks/useHint'
import {
  getQueueHintAnchors,
  isQueueHintAnchor,
  pickQueueHint,
  type QueueHintAnchors,
} from '../../services/queueAnchors'
import { HintPlacement } from '../../types'
import InlineHint from '../InlineHint'

export type QueueTxHintProps = {
  txId: string
}

const QueueTxHintContent = ({ txId, anchors }: QueueTxHintProps & { anchors: QueueHintAnchors }) => {
  const awaitingSignaturesHint = useHint(HintPlacement.QUEUE_TX_AWAITING_SIGNATURES)
  const queueHint = useHint(HintPlacement.QUEUE)
  const hint = pickQueueHint(txId, anchors, { awaitingSignaturesHint, queueHint })

  return hint ? <InlineHint hint={hint} /> : null
}

/**
 * The inline hint slot of a queue transaction item. At most one hint shows in the whole queue,
 * on the item it is anchored to, and only on the queue page while no transaction flow is open
 * (so never next to signing, confirm or review steps).
 */
const QueueTxHint = ({ txId }: QueueTxHintProps): ReactElement | null => {
  const { pathname } = useRouter()
  const { txFlow } = useContext(TxModalContext)
  const queuedTxs = useAppSelector(selectQueuedTransactions)
  const anchors = useMemo(() => getQueueHintAnchors(queuedTxs), [queuedTxs])

  if (pathname !== AppRoutes.transactions.queue || txFlow || !isQueueHintAnchor(txId, anchors)) return null

  return <QueueTxHintContent txId={txId} anchors={anchors} />
}

export default QueueTxHint
