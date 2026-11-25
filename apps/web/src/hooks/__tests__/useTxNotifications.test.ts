import { faker } from '@faker-js/faker'
import { http } from 'msw'
import { act, renderHook } from '@/tests/test-utils'
import { server } from '@/tests/server'
import { chainBuilder } from '@/tests/builders/chains'
import { txDispatch, TxEvent } from '@/services/tx/txEvents'
import { getStoreInstance } from '@/store'
import { selectNotifications } from '@/store/notificationsSlice'
import * as useChains from '@/hooks/useChains'
import useSafeAddress from '@/hooks/useSafeAddress'
import type { RootState } from '@/store'
import useTxNotifications from '../useTxNotifications'
import { checksumAddress } from '@safe-global/utils/utils/addresses'

jest.mock('@/hooks/useSafeAddress')
jest.mock('@/hooks/useTxQueue', () => ({
  __esModule: true,
  default: () => ({ page: undefined, loading: false, error: undefined }),
}))

const TX_DETAILS_URL = /\/chains\/[^/]+\/transactions\//

describe('useTxNotifications', () => {
  const chain = chainBuilder().with({ chainId: '1', shortName: 'eth' }).build()
  const safeAddress = faker.finance.ethereumAddress()

  beforeEach(() => {
    jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chain)
    ;(useSafeAddress as jest.Mock).mockReturnValue(safeAddress)
  })

  afterEach(() => jest.restoreAllMocks())

  it('links private transactions to the private tx page without requesting the gateway', async () => {
    const requestSpy = jest.fn()
    server.use(
      http.all('*', ({ request }) => {
        requestSpy(request.url)
      }),
    )
    const safeTxHash = `0x${'b'.repeat(64)}`
    const localId = 'c'.repeat(32)
    const key = `1:${checksumAddress(safeAddress)}`
    renderHook(() => useTxNotifications(), {
      initialReduxState: {
        privateQueue: {
          modes: { [key]: 'links' },
          txs: { [key]: { [safeTxHash]: { chainId: '1', safeAddress, safeTxHash, localId } } },
        },
      } as unknown as Partial<RootState>,
    })

    const txId = `private_${safeAddress}_${safeTxHash}`
    txDispatch(TxEvent.SUCCESS, { txId, nonce: 7, chainId: '1', safeAddress, txHash: '0x123' })
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

    const notifications = Object.values(selectNotifications(getStoreInstance().getState()))
    expect(notifications).toHaveLength(1)
    expect(notifications[0]).toMatchObject({
      title: 'Transaction',
      message: 'Successfully executed.',
      link: {
        href: { pathname: '/transactions/private', query: { safe: `eth:${safeAddress}`, id: localId } },
        title: 'View transaction',
      },
    })
    expect(JSON.stringify(notifications[0].link)).not.toContain('b'.repeat(64))

    const requestedUrls = requestSpy.mock.calls.map(([url]) => String(url))
    expect(requestedUrls.filter((url) => TX_DETAILS_URL.test(url))).toEqual([])
  })

  it('gives no link to a private transaction that is not stored in this browser', async () => {
    renderHook(() => useTxNotifications())

    const txId = `private_${safeAddress}_0x${'d'.repeat(64)}`
    txDispatch(TxEvent.SUCCESS, { txId, nonce: 7, chainId: '1', safeAddress, txHash: '0x123' })
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))

    const notifications = Object.values(selectNotifications(getStoreInstance().getState()))
    expect(notifications).toHaveLength(1)
    expect(notifications[0].link).toBeUndefined()
  })
})
