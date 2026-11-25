import { useContext, useEffect, type ReactElement } from 'react'
import { http } from 'msw'
import { faker } from '@faker-js/faker'
import type { SafeTransaction } from '@safe-global/types-kit'
import { act, fireEvent, render, screen, waitFor } from '@/tests/test-utils'
import { server } from '@/tests/server'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import * as useChains from '@/hooks/useChains'
import { FEATURES } from '@safe-global/utils/utils/chains'
import type { RootState } from '@/store'
import { privateSafeKey } from '@/features/private-queue/utils/safeKey'
import useTxPreview from '@/components/tx/confirmation-views/useTxPreview'
import ReviewTransaction, { type ReviewTransactionProps } from '@/components/tx/ReviewTransactionV2'
import { SafeTxContext } from '../SafeTxProvider'
import { TxFlow } from '../TxFlow'

jest.mock('@/components/tx/confirmation-views/useTxPreview', () => {
  const actual = jest.requireActual('@/components/tx/confirmation-views/useTxPreview')
  return { __esModule: true, default: jest.fn(actual.default) }
})

jest.mock('@/features/private-queue/components/PrivateTxReview', () => ({
  __esModule: true,
  default: ({ onSubmit }: { onSubmit: (args?: { txId?: string }) => void }) => (
    <button data-testid="private-tx-review" onClick={() => onSubmit({ txId: 'private_test' })}>
      Private review
    </button>
  ),
}))

const SAFE_NONCE = 5
const BLOCKED_PATHS = ['/preview', '/security/', '/estimations']

// A legacy Safe needs safeTxGas, so the public flow requests /estimations and the private flow must not
const safe = extendedSafeInfoBuilder()
  .with({ chainId: '1', nonce: SAFE_NONCE, version: '1.1.1', deployed: true })
  .build()
const safeAddress = safe.address.value

const buildSafeTx = (): SafeTransaction =>
  ({
    data: {
      to: faker.finance.ethereumAddress(),
      value: '1000',
      data: '0x',
      operation: 0,
      safeTxGas: '0',
      baseGas: '0',
      gasPrice: '0',
      gasToken: '0x0000000000000000000000000000000000000000',
      refundReceiver: '0x0000000000000000000000000000000000000000',
      nonce: SAFE_NONCE,
    },
    signatures: new Map(),
    addSignature: jest.fn(),
    encodedSignatures: jest.fn(),
    getSignature: jest.fn(),
  }) as SafeTransaction

const useBuildSafeTx = () => {
  const { setSafeTx } = useContext(SafeTxContext)
  useEffect(() => {
    setSafeTx(buildSafeTx())
  }, [setSafeTx])
}

const V2Review = ({ children, ...props }: ReviewTransactionProps): ReactElement => {
  useBuildSafeTx()
  return <ReviewTransaction {...props}>{children}</ReviewTransaction>
}

const CustomReview = ({ onSubmit }: ReviewTransactionProps): ReactElement => {
  useBuildSafeTx()
  return (
    <button data-testid="custom-review" onClick={() => onSubmit()}>
      Continue
    </button>
  )
}

const buildState = (mode: 'off' | 'links') =>
  ({
    safeInfo: { data: safe, loading: false, loaded: true },
    privateQueue: { modes: { [privateSafeKey('1', safeAddress)]: mode }, txs: {} },
  }) as unknown as Partial<RootState>

describe('TxFlow', () => {
  let requestedUrls: string[]

  beforeEach(() => {
    requestedUrls = []
    server.use(
      http.all('*', ({ request }) => {
        requestedUrls.push(request.url)
      }),
    )
    jest.spyOn(useChains, 'useHasFeature').mockImplementation((feature) => feature === FEATURES.PRIVATE_QUEUE)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    ;(useTxPreview as jest.Mock).mockClear()
  })

  const waitForRequests = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)))

  const blockedRequests = () => requestedUrls.filter((url) => BLOCKED_PATHS.some((path) => url.includes(path)))

  describe('private queue links mode', () => {
    it('renders the private review instead of the public review for a new transaction', async () => {
      const onSubmit = jest.fn()
      render(<TxFlow ReviewTransactionComponent={V2Review} onSubmit={onSubmit} />, {
        initialReduxState: buildState('links'),
      })

      const privateReview = await screen.findByTestId('private-tx-review')
      await waitForRequests()

      expect(useTxPreview).not.toHaveBeenCalled()
      expect(screen.queryByText('Confirm transaction')).not.toBeInTheDocument()
      expect(blockedRequests()).toEqual([])

      fireEvent.click(privateReview)
      expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ txId: 'private_test' }))
    })

    it('lands a custom review on the private review instead of the receipt step', async () => {
      render(<TxFlow ReviewTransactionComponent={CustomReview} />, { initialReduxState: buildState('links') })

      fireEvent.click(await screen.findByTestId('custom-review'))

      expect(await screen.findByTestId('private-tx-review')).toBeInTheDocument()
      await waitForRequests()
      expect(useTxPreview).not.toHaveBeenCalled()
      expect(blockedRequests()).toEqual([])
    })

    it('keeps the public review for an existing transaction', async () => {
      render(<TxFlow txId={`multisig_${safeAddress}_0x${'a'.repeat(64)}`} ReviewTransactionComponent={V2Review} />, {
        initialReduxState: buildState('links'),
      })

      await waitFor(() => expect(useTxPreview).toHaveBeenCalled())
      expect(screen.queryByTestId('private-tx-review')).not.toBeInTheDocument()
    })
  })

  it('uses the public review when the private queue is off', async () => {
    render(<TxFlow ReviewTransactionComponent={V2Review} />, { initialReduxState: buildState('off') })

    await waitFor(() => expect(useTxPreview).toHaveBeenCalled())
    await waitForRequests()
    expect(screen.queryByTestId('private-tx-review')).not.toBeInTheDocument()
    expect(requestedUrls.some((url) => url.includes('/preview'))).toBe(true)
    expect(requestedUrls.some((url) => url.includes('/estimations'))).toBe(true)
  })
})
