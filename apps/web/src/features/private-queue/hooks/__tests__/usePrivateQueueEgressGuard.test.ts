import { faker } from '@faker-js/faker'
import { http, HttpResponse } from 'msw'
import { act, renderHook } from '@/tests/test-utils'
import { server } from '@/tests/server'
import { GATEWAY_URL } from '@/config/gateway'
import { useAppDispatch, type RootState } from '@/store'
import { HYDRATE_ACTION } from '@/store/useHydrateStore'
import { upsertPrivateTx } from '../../store'
import { usePrivateQueueEgressGuard } from '../usePrivateQueueEgressGuard'
import { privateSafeKey } from '../../utils/safeKey'
import { PrivateQueueEgressError } from '../../services/egressGuard'

const safeAddress = faker.finance.ethereumAddress()
const SAFE_B = faker.finance.ethereumAddress()
const linksState = {
  privateQueue: { modes: { [privateSafeKey('1', safeAddress)]: 'links' }, txs: {} },
} as unknown as Partial<RootState>
const PREVIEW_URL = `${GATEWAY_URL}/v1/chains/1/transactions/${safeAddress}/preview`
const TOKEN = `v1.${faker.string.alphanumeric(120)}`

describe('usePrivateQueueEgressGuard', () => {
  let originalFetch: typeof fetch

  beforeEach(() => {
    originalFetch = window.fetch
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
    server.use(http.post(`${GATEWAY_URL}/v1/echo`, () => HttpResponse.json({ ok: true })))
  })

  afterEach(() => {
    delete window.__safePrivateLink
    jest.restoreAllMocks()
  })

  it('installs nothing when no Safe is in links mode and no link was captured', () => {
    const { unmount } = renderHook(() => usePrivateQueueEgressGuard())

    expect(window.fetch).toBe(originalFetch)
    unmount()
    expect(window.fetch).toBe(originalFetch)
  })

  it('guards requests while a Safe is in links mode and restores fetch on unmount', async () => {
    const { unmount } = renderHook(() => usePrivateQueueEgressGuard(), { initialReduxState: linksState })

    expect(window.fetch).not.toBe(originalFetch)
    await expect(fetch(PREVIEW_URL)).rejects.toBeInstanceOf(PrivateQueueEgressError)

    unmount()
    expect(window.fetch).toBe(originalFetch)
  })

  it('reads the latest store state for every request', async () => {
    const data = `0x${faker.string.hexadecimal({ length: 72, casing: 'lower', prefix: '' })}`
    const { result, unmount } = renderHook(
      () => {
        usePrivateQueueEgressGuard()
        return useAppDispatch()
      },
      { initialReduxState: linksState },
    )
    const send = () => fetch(`${GATEWAY_URL}/v1/echo`, { method: 'POST', body: JSON.stringify({ data }) })

    await expect(send()).resolves.toBeInstanceOf(Response)

    act(() => {
      result.current(
        upsertPrivateTx({
          chainId: '1',
          safeAddress,
          safeVersion: '1.4.1',
          safeTxHash: `0x${'aa'.repeat(32)}`,
          tx: {
            to: safeAddress,
            value: '0',
            data,
            operation: 0,
            safeTxGas: '0',
            baseGas: '0',
            gasPrice: '0',
            gasToken: safeAddress,
            refundReceiver: safeAddress,
            nonce: 0,
          },
          signatures: {},
          createdAt: 1,
        }),
      )
    })

    await expect(send()).rejects.toBeInstanceOf(PrivateQueueEgressError)
    unmount()
  })

  it('keeps guarding the valid Safe after hydrating a corrupted state', async () => {
    window.localStorage.clear()
    const { result, unmount } = renderHook(
      () => {
        usePrivateQueueEgressGuard()
        return useAppDispatch()
      },
      { initialReduxState: { privateQueue: { modes: {}, txs: {} } } as unknown as Partial<RootState> },
    )
    expect(window.fetch).toBe(originalFetch)

    act(() => {
      result.current({
        type: HYDRATE_ACTION,
        payload: {
          privateQueue: {
            modes: {
              [privateSafeKey('1', safeAddress)]: 'links',
              broken: 'links',
              [privateSafeKey('1', SAFE_B)]: 'foo',
            },
            txs: { [privateSafeKey('1', safeAddress)]: { [`0x${'aa'.repeat(32)}`]: { signatures: null } } },
          },
        },
      })
    })

    expect(window.fetch).not.toBe(originalFetch)
    await expect(fetch(PREVIEW_URL)).rejects.toBeInstanceOf(PrivateQueueEgressError)
    unmount()
  })

  it('protects a captured link token for the session without consuming it', async () => {
    window.__safePrivateLink = TOKEN

    const { unmount } = renderHook(() => usePrivateQueueEgressGuard())
    expect(window.__safePrivateLink).toBe(TOKEN)

    delete window.__safePrivateLink
    await act(async () => {
      await expect(
        fetch(`${GATEWAY_URL}/v1/echo`, { method: 'POST', body: JSON.stringify({ link: TOKEN }) }),
      ).rejects.toBeInstanceOf(PrivateQueueEgressError)
    })

    unmount()
    expect(window.fetch).toBe(originalFetch)
  })
})
