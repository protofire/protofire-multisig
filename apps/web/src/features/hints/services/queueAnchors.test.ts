import type { TransactionQueuedItem } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { executionInfoBuilder, safeTxSummaryBuilder } from '@/tests/builders/safeTx'
import { HintPlacement, type Hint } from '../types'
import { getQueueHintAnchors, isQueueHintAnchor, pickQueueHint, type QueueHintAnchors } from './queueAnchors'

const queuedItem = (
  id: string,
  {
    submitted,
    required,
    status = 'AWAITING_CONFIRMATIONS' as const,
  }: { submitted: number; required: number; status?: 'AWAITING_CONFIRMATIONS' | 'AWAITING_EXECUTION' },
): TransactionQueuedItem => ({
  type: 'TRANSACTION',
  conflictType: 'None',
  transaction: safeTxSummaryBuilder()
    .with({
      id,
      txStatus: status,
      executionInfo: executionInfoBuilder()
        .with({ confirmationsSubmitted: submitted, confirmationsRequired: required })
        .build(),
    })
    .build(),
})

const buildHint = (id: Hint['id'], placement: HintPlacement, priority: number): Hint => ({
  id,
  surface: 'inline',
  placement,
  priority,
  isEligible: () => true,
  isSuppressed: () => false,
  title: id,
  body: id,
})

const proposers = buildHint('proposers', HintPlacement.QUEUE_TX_AWAITING_SIGNATURES, 20)
const batching = buildHint('batching', HintPlacement.QUEUE, 10)

describe('getQueueHintAnchors', () => {
  it('returns no anchors for an empty or missing queue', () => {
    expect(getQueueHintAnchors()).toEqual({ awaitingSignaturesTxId: undefined, firstQueuedTxId: undefined })
    expect(getQueueHintAnchors([])).toEqual({ awaitingSignaturesTxId: undefined, firstQueuedTxId: undefined })
  })

  it('anchors to the first queued tx and the first tx awaiting signatures', () => {
    const items = [
      queuedItem('ready', { submitted: 2, required: 2, status: 'AWAITING_EXECUTION' }),
      queuedItem('awaiting-1', { submitted: 1, required: 2 }),
      queuedItem('awaiting-2', { submitted: 0, required: 2 }),
    ]

    expect(getQueueHintAnchors(items)).toEqual({ awaitingSignaturesTxId: 'awaiting-1', firstQueuedTxId: 'ready' })
  })

  it('has no awaiting-signatures anchor when every tx is fully signed', () => {
    const items = [queuedItem('ready', { submitted: 3, required: 2, status: 'AWAITING_EXECUTION' })]

    expect(getQueueHintAnchors(items)).toEqual({ awaitingSignaturesTxId: undefined, firstQueuedTxId: 'ready' })
  })
})

describe('isQueueHintAnchor', () => {
  const anchors: QueueHintAnchors = { awaitingSignaturesTxId: 'a', firstQueuedTxId: 'b' }

  it.each([
    ['a', true],
    ['b', true],
    ['c', false],
  ])('%s -> %s', (txId, expected) => {
    expect(isQueueHintAnchor(txId, anchors)).toBe(expected)
  })
})

describe('pickQueueHint', () => {
  const anchors: QueueHintAnchors = { awaitingSignaturesTxId: 'awaiting', firstQueuedTxId: 'first' }

  it('shows the higher-priority hint on its anchor only', () => {
    const hints = { awaitingSignaturesHint: proposers, queueHint: batching }

    expect(pickQueueHint('awaiting', anchors, hints)).toBe(proposers)
    expect(pickQueueHint('first', anchors, hints)).toBeUndefined()
    expect(pickQueueHint('other', anchors, hints)).toBeUndefined()
  })

  it('falls back to the queue hint when there is no awaiting-signatures hint', () => {
    expect(pickQueueHint('first', anchors, { queueHint: batching })).toBe(batching)
    expect(pickQueueHint('awaiting', anchors, { queueHint: batching })).toBeUndefined()
  })

  it('falls back to the queue hint when no tx awaits signatures', () => {
    const noAwaiting = { firstQueuedTxId: 'first' }

    expect(pickQueueHint('first', noAwaiting, { awaitingSignaturesHint: proposers, queueHint: batching })).toBe(
      batching,
    )
  })

  it('shows one hint when both anchors are the same tx', () => {
    const sameTx = { awaitingSignaturesTxId: 'tx', firstQueuedTxId: 'tx' }

    expect(pickQueueHint('tx', sameTx, { awaitingSignaturesHint: proposers, queueHint: batching })).toBe(proposers)
  })

  it('returns nothing without hints or anchors', () => {
    expect(pickQueueHint('awaiting', anchors, {})).toBeUndefined()
    expect(pickQueueHint('awaiting', {}, { awaitingSignaturesHint: proposers, queueHint: batching })).toBeUndefined()
  })
})
