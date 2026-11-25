import { http } from 'msw'
import { Interface } from 'ethers'
import type Safe from '@safe-global/protocol-kit'
import { EthSafeTransaction } from '@safe-global/protocol-kit'
import { OperationType, type MetaTransactionData } from '@safe-global/types-kit'
import { act, render, screen } from '@/tests/test-utils'
import { server } from '@/tests/server'
import { faker } from '@faker-js/faker'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import * as useChains from '@/hooks/useChains'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import { FEATURES } from '@safe-global/utils/utils/chains'
import type { RootState } from '@/store'
import type { DraftBatchItem } from '@/store/batchSlice'
import { privateSafeKey } from '@/features/private-queue/utils/safeKey'
import BatchTxList from '../BatchTxList'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const erc20 = new Interface(['function transfer(address to, uint256 value)'])

const safe = extendedSafeInfoBuilder().with({ chainId: '1', deployed: true }).build()
const safeAddress = safe.address.value

const transferItem: DraftBatchItem = {
  id: 'draft-1',
  timestamp: 1,
  txData: {
    to: checksumAddress(faker.finance.ethereumAddress()),
    value: '0',
    data: erc20.encodeFunctionData('transfer', [checksumAddress(faker.finance.ethereumAddress()), 5n]),
    operation: OperationType.Call,
  },
}

const buildState = (mode: 'off' | 'links') =>
  ({
    safeInfo: { data: safe, loading: false, loaded: true },
    privateQueue: { modes: { [privateSafeKey('1', safeAddress)]: mode }, txs: {} },
  }) as unknown as Partial<RootState>

describe('BatchTxList', () => {
  let requestedUrls: string[]
  let requests: string[]

  beforeEach(() => {
    requestedUrls = []
    requests = []
    server.use(
      http.all('*', async ({ request }) => {
        requestedUrls.push(request.url)
        const body = request.body ? await request.clone().text() : ''
        requests.push(`${request.url} ${body}`.toLowerCase())
      }),
    )
    jest.spyOn(useChains, 'useHasFeature').mockImplementation((feature) => feature === FEATURES.PRIVATE_QUEUE)
    const mockSdk = {
      createTransaction: async ({ transactions }: { transactions: MetaTransactionData[] }) =>
        new EthSafeTransaction({
          ...transactions[0],
          operation: OperationType.Call,
          safeTxGas: '0',
          baseGas: '0',
          gasPrice: '0',
          gasToken: ZERO_ADDRESS,
          refundReceiver: ZERO_ADDRESS,
          nonce: 0,
        }),
    }
    setSafeSDK(mockSdk as unknown as Safe)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    setSafeSDK(undefined)
  })

  const waitForRequests = () => act(() => new Promise((resolve) => setTimeout(resolve, 300)))

  const previewRequests = () => requestedUrls.filter((url) => url.includes('/preview'))
  const draftCalldata = transferItem.txData.data.slice(2).toLowerCase()
  const requestsWithDraftCalldata = () => requests.filter((request) => request.includes(draftCalldata))

  it('decodes the drafts locally for a Safe in private queue links mode', async () => {
    render(<BatchTxList txItems={[transferItem]} />, { initialReduxState: buildState('links') })

    expect(await screen.findByText('transfer', { selector: 'b' })).toBeInTheDocument()
    await waitForRequests()
    expect(previewRequests()).toEqual([])
    expect(requestsWithDraftCalldata()).toEqual([])
  })

  it('decodes the drafts through the gateway preview for other Safes', async () => {
    render(<BatchTxList txItems={[transferItem]} />, { initialReduxState: buildState('off') })

    await waitForRequests()
    expect(previewRequests()).toHaveLength(1)
    expect(requestsWithDraftCalldata()).toHaveLength(1)
  })
})
