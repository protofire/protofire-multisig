import { faker } from '@faker-js/faker'
import { http, HttpResponse } from 'msw'
import {
  type TransactionDetails,
  useTransactionsGetTransactionByIdV1Query,
} from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { TransactionInfoType, TransferDirection } from '@safe-global/store/gateway/types'
import { GATEWAY_URL } from '@/config/gateway'
import useAddressBook from '@/hooks/useAddressBook'
import useChainId from '@/hooks/useChainId'
import useTxDetails from '@/hooks/useTxDetails'
import { server } from '@/tests/server'
import { render, renderHook, screen, waitFor } from '@/tests/test-utils'
import { useExecutedTxSignals } from './useExecutedTxSignals'

jest.mock('@/hooks/useChainId', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/hooks/useAddressBook', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@safe-global/store/gateway/AUTO_GENERATED/transactions', () => ({
  ...jest.requireActual('@safe-global/store/gateway/AUTO_GENERATED/transactions'),
  useTransactionsGetTransactionByIdV1Query: jest.fn(),
}))

const { useTransactionsGetTransactionByIdV1Query: actualQueryHook } = jest.requireActual(
  '@safe-global/store/gateway/AUTO_GENERATED/transactions',
)

const CHAIN_ID = '1'
const TX_ID = 'multisig_0x123'
const RECIPIENT = faker.finance.ethereumAddress()

const transferOut = {
  txId: TX_ID,
  txInfo: {
    type: TransactionInfoType.TRANSFER,
    direction: TransferDirection.OUTGOING,
    sender: { value: faker.finance.ethereumAddress() },
    recipient: { value: RECIPIENT },
    transferInfo: { type: 'NATIVE_COIN', value: '1' },
  },
}

describe('useExecutedTxSignals', () => {
  let requests: string[]

  beforeEach(() => {
    jest.clearAllMocks()
    jest.mocked(useTransactionsGetTransactionByIdV1Query).mockImplementation(actualQueryHook)
    requests = []
    ;(useChainId as jest.Mock).mockReturnValue(CHAIN_ID)
    ;(useAddressBook as jest.Mock).mockReturnValue({})
    server.use(
      http.get(`${GATEWAY_URL}/v1/chains/:chainId/transactions/:id`, ({ params }) => {
        requests.push(`${params.chainId}:${params.id}`)
        return HttpResponse.json(transferOut)
      }),
    )
  })

  it('is undefined while the tx details load', () => {
    expect(renderHook(() => useExecutedTxSignals(TX_ID)).result.current).toBeUndefined()
  })

  it('is undefined without a txId and does not request anything', async () => {
    const { result } = renderHook(() => useExecutedTxSignals())

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(result.current).toBeUndefined()
    expect(requests).toEqual([])
  })

  it('maps the tx details with the address book', async () => {
    ;(useAddressBook as jest.Mock).mockReturnValue({ [RECIPIENT]: 'Alice' })

    const { result } = renderHook(() => useExecutedTxSignals(TX_ID))

    await waitFor(() => expect(result.current).toEqual({ kind: 'transfer-out', recipientKnown: true }))
    expect(requests).toEqual([`${CHAIN_ID}:${TX_ID}`])
  })

  it('keeps the same signal object between renders', () => {
    const addressBook = {}
    ;(useAddressBook as jest.Mock).mockReturnValue(addressBook)
    jest
      .mocked(useTransactionsGetTransactionByIdV1Query)
      .mockReturnValue({ currentData: transferOut as unknown as TransactionDetails } as unknown as ReturnType<
        typeof useTransactionsGetTransactionByIdV1Query
      >)

    const { result, rerender } = renderHook(() => useExecutedTxSignals(TX_ID))
    const first = result.current
    rerender()

    expect(result.current).toBe(first)
  })

  it('subscribes without forcing a refetch on mount', () => {
    renderHook(() => useExecutedTxSignals(TX_ID))

    expect(useTransactionsGetTransactionByIdV1Query).toHaveBeenCalledWith(
      { chainId: CHAIN_ID, id: TX_ID },
      { skip: false },
    )
  })

  it('reuses the cached details without a new request when mounted after the screen loaded them', async () => {
    const Signals = () => {
      const signal = useExecutedTxSignals(TX_ID)
      return <span data-testid="signal">{signal?.kind}</span>
    }
    const Screen = () => {
      const [txDetails] = useTxDetails(TX_ID)
      return txDetails ? <Signals /> : null
    }

    render(<Screen />)

    expect(await screen.findByTestId('signal')).toHaveTextContent('transfer-out')
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(requests).toEqual([`${CHAIN_ID}:${TX_ID}`])
  })
})
