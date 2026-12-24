import type { ReactElement } from 'react'
import type { TransactionQueuedItem } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { render, screen } from '@/tests/test-utils'
import { executionInfoBuilder, safeTxSummaryBuilder } from '@/tests/builders/safeTx'
import { AppRoutes } from '@/config/routes'
import { TxModalContext, type TxModalContextType } from '@/components/tx-flow'
import { useHint } from '../../hooks/useHint'
import { HintPlacement, type Hint } from '../../types'
import QueueTxHint from '.'

jest.mock('../../hooks/useHint', () => ({ useHint: jest.fn() }))
jest.mock('../InlineHint', () => ({
  __esModule: true,
  default: ({ hint }: { hint: Hint }) => <div data-testid="inline-hint">{hint.id}</div>,
}))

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

const queuedItem = (id: string, submitted: number, required: number): TransactionQueuedItem => ({
  type: 'TRANSACTION',
  conflictType: 'None',
  transaction: safeTxSummaryBuilder()
    .with({
      id,
      txStatus: submitted < required ? 'AWAITING_CONFIRMATIONS' : 'AWAITING_EXECUTION',
      executionInfo: executionInfoBuilder()
        .with({ confirmationsSubmitted: submitted, confirmationsRequired: required })
        .build(),
    })
    .build(),
})

const QUEUE = [queuedItem('ready', 2, 2), queuedItem('awaiting', 1, 2), queuedItem('awaiting-2', 0, 2)]

const mockHints = (hints: Partial<Record<HintPlacement, Hint>>) =>
  (useHint as jest.Mock).mockImplementation((placement: HintPlacement) => hints[placement])

const txModalContext = (txFlow?: ReactElement): TxModalContextType => ({
  txFlow,
  setTxFlow: jest.fn(),
  setFullWidth: jest.fn(),
})

const renderItems = ({
  pathname = AppRoutes.transactions.queue,
  txFlow,
}: { pathname?: string; txFlow?: ReactElement } = {}) =>
  render(
    <TxModalContext.Provider value={txModalContext(txFlow)}>
      {QUEUE.map(({ transaction }) => (
        <div key={transaction.id} data-testid={`item-${transaction.id}`}>
          <QueueTxHint txId={transaction.id} />
        </div>
      ))}
    </TxModalContext.Provider>,
    {
      routerProps: { pathname },
      initialReduxState: {
        txQueue: { data: { results: QUEUE }, loaded: true, loading: false },
      },
    },
  )

const getRenderedHints = () => screen.queryAllByTestId('inline-hint').map((element) => element.textContent)

describe('QueueTxHint', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('renders the proposers hint once, on the first tx awaiting signatures', () => {
    mockHints({ [HintPlacement.QUEUE_TX_AWAITING_SIGNATURES]: proposers, [HintPlacement.QUEUE]: batching })

    renderItems()

    expect(getRenderedHints()).toEqual(['proposers'])
    expect(screen.getByTestId('item-awaiting')).toHaveTextContent('proposers')
  })

  it('renders the batching hint on the first queued tx when proposers has nothing to show', () => {
    mockHints({ [HintPlacement.QUEUE]: batching })

    renderItems()

    expect(getRenderedHints()).toEqual(['batching'])
    expect(screen.getByTestId('item-ready')).toHaveTextContent('batching')
  })

  it('renders nothing when no hint is selected (e.g. FEATURE_HINTS is off)', () => {
    mockHints({})

    renderItems()

    expect(getRenderedHints()).toEqual([])
  })

  it('renders nothing outside the queue page', () => {
    mockHints({ [HintPlacement.QUEUE_TX_AWAITING_SIGNATURES]: proposers, [HintPlacement.QUEUE]: batching })

    renderItems({ pathname: AppRoutes.transactions.history })

    expect(getRenderedHints()).toEqual([])
  })

  it('renders nothing while a transaction flow (signing, confirm, review) is open', () => {
    mockHints({ [HintPlacement.QUEUE_TX_AWAITING_SIGNATURES]: proposers, [HintPlacement.QUEUE]: batching })

    renderItems({ txFlow: <div>Sign transaction</div> })

    expect(getRenderedHints()).toEqual([])
  })

  it('does not select hints for items that are not anchors', () => {
    mockHints({ [HintPlacement.QUEUE_TX_AWAITING_SIGNATURES]: proposers })

    render(<QueueTxHint txId="awaiting-2" />, {
      routerProps: { pathname: AppRoutes.transactions.queue },
      initialReduxState: { txQueue: { data: { results: QUEUE }, loaded: true, loading: false } },
    })

    expect(useHint).not.toHaveBeenCalled()
    expect(getRenderedHints()).toEqual([])
  })
})
