import { http, HttpResponse } from 'msw'
import { faker } from '@faker-js/faker'
import { act, renderHook, waitFor } from '@/tests/test-utils'
import { server } from '@/tests/server'
import { GATEWAY_URL } from '@/config/gateway'
import useLoadSafeInfo from '@/hooks/loadables/useLoadSafeInfo'
import * as useChains from '@/hooks/useChains'
import * as useChainId from '@/hooks/useChainId'
import * as useSafeAddressFromUrl from '@/hooks/useSafeAddressFromUrl'
import * as web3 from '@/hooks/wallets/web3ReadOnly'
import type { RootState } from '@/store'
import { privateSafeKey } from '@/features/private-queue/utils/safeKey'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import type { JsonRpcProvider } from 'ethers'

jest.mock('@/features/private-queue/services/readSafeInfoFromChain', () => ({ readSafeInfoFromChain: jest.fn() }))

jest.mock('@/config/constants', () => ({ ...jest.requireActual('@/config/constants'), POLLING_INTERVAL: 100 }))

let mockTick: () => void = () => {}
jest.mock('@/hooks/useIntervalCounter', () => {
  const { useState } = jest.requireActual('react')
  return {
    __esModule: true,
    default: function useIntervalCounter() {
      const [count, setCount] = useState(0)
      mockTick = () => setCount((c: number) => c + 1)
      return [count, jest.fn()]
    },
  }
})

const chainId = '1'
const safeAddress = faker.finance.ethereumAddress()
const otherSafeAddress = faker.finance.ethereumAddress()
const fallbackInfo = extendedSafeInfoBuilder()
  .with({ chainId, nonce: 42, address: { value: safeAddress } })
  .build()

const stateWithMode = (mode: 'links' | 'off') =>
  ({
    privateQueue: {
      modes: { [privateSafeKey(chainId, safeAddress)]: mode, [privateSafeKey(chainId, otherSafeAddress)]: mode },
      txs: {},
    },
  }) as unknown as Partial<RootState>

describe('useLoadSafeInfo private queue fallback', () => {
  const readMock = jest.requireMock('@/features/private-queue/services/readSafeInfoFromChain')
    .readSafeInfoFromChain as jest.Mock

  beforeEach(() => {
    jest.spyOn(useChainId, 'default').mockReturnValue(chainId)
    jest.spyOn(useSafeAddressFromUrl, 'useSafeAddressFromUrl').mockReturnValue(safeAddress)
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(true)
    jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(undefined)
    jest.spyOn(web3, 'useWeb3ReadOnly').mockReturnValue({} as JsonRpcProvider)
    server.use(
      http.get(`${GATEWAY_URL}/v1/chains/:chainId/safes/:address`, () => new HttpResponse(null, { status: 503 })),
    )
    readMock.mockReset()
  })

  afterEach(() => jest.restoreAllMocks())

  it('returns RPC data without an error for a links Safe when the gateway fails', async () => {
    readMock.mockResolvedValue(fallbackInfo)

    const { result } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('links') })

    await waitFor(() => expect(result.current[0]?.nonce).toBe(42), { timeout: 5000 })
    expect(result.current[1]).toBeUndefined()
    expect(result.current[2]).toBe(false)
  })

  it('keeps the gateway error for an off Safe', async () => {
    readMock.mockResolvedValue(fallbackInfo)

    const { result } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('off') })

    await waitFor(() => expect(result.current[1]).toBeInstanceOf(Error))
    expect(result.current[0]).toBeUndefined()
    expect(readMock).not.toHaveBeenCalled()
  })

  it('keeps the gateway error when the RPC fallback fails too', async () => {
    readMock.mockRejectedValue(new Error('rpc down'))

    const { result } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('links') })

    await waitFor(() => expect(readMock).toHaveBeenCalled())
    await waitFor(() => expect(result.current[1]).toBeInstanceOf(Error))
    expect(result.current[1]?.message).not.toContain('rpc down')
  })

  it('prefers fresh RPC data over stale gateway data when a later gateway poll fails', async () => {
    const cgwInfo = extendedSafeInfoBuilder().with({ chainId, nonce: 1 }).build()
    let calls = 0
    server.use(
      http.get(`${GATEWAY_URL}/v1/chains/:chainId/safes/:address`, () =>
        calls++ === 0 ? HttpResponse.json(cgwInfo) : new HttpResponse(null, { status: 503 }),
      ),
    )
    readMock.mockResolvedValue(fallbackInfo)

    const { result } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('links') })

    await waitFor(() => expect(result.current[0]?.nonce).toBe(1), { timeout: 5000 })
    await waitFor(() => expect(result.current[0]?.nonce).toBe(42), { timeout: 5000 })
    expect(result.current[1]).toBeUndefined()
  })

  it('re-reads from RPC on each poll tick without clearing data', async () => {
    readMock.mockResolvedValueOnce(fallbackInfo).mockResolvedValue({ ...fallbackInfo, nonce: 43 })

    const { result } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('links') })

    await waitFor(() => expect(result.current[0]?.nonce).toBe(42), { timeout: 5000 })
    act(() => mockTick())

    await waitFor(() => expect(result.current[0]?.nonce).toBe(43), { timeout: 5000 })
    expect(result.current[1]).toBeUndefined()
  })

  it('stays loading without an error while the RPC fallback is in flight', async () => {
    readMock.mockReturnValue(new Promise(() => {}))

    const { result } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('links') })

    await waitFor(() => expect(readMock).toHaveBeenCalled(), { timeout: 5000 })
    expect(result.current[1]).toBeUndefined()
    expect(result.current[2]).toBe(true)
  })

  it('never returns the RPC data of the previous Safe after a Safe switch', async () => {
    readMock.mockImplementation((_, __, address: string) =>
      address === safeAddress ? Promise.resolve(fallbackInfo) : new Promise(() => {}),
    )
    const addressSpy = jest.spyOn(useSafeAddressFromUrl, 'useSafeAddressFromUrl').mockReturnValue(otherSafeAddress)

    const { result, rerender } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('links') })
    await waitFor(() => expect(readMock).toHaveBeenCalledWith(expect.anything(), chainId, otherSafeAddress))

    addressSpy.mockReturnValue(safeAddress)
    rerender()
    await waitFor(() => expect(result.current[0]?.nonce).toBe(42), { timeout: 5000 })

    addressSpy.mockReturnValue(otherSafeAddress)
    rerender()

    expect(result.current[0]?.address.value).not.toBe(safeAddress)
  })

  it.each([
    ['another chain', { chainId: '5' }],
    ['another Safe', { address: { value: otherSafeAddress } }],
  ])('never returns RPC data read for %s', async (_, overrides) => {
    readMock.mockResolvedValue({ ...fallbackInfo, ...overrides })

    const { result } = renderHook(() => useLoadSafeInfo(), { initialReduxState: stateWithMode('links') })

    await waitFor(() => expect(readMock).toHaveBeenCalled(), { timeout: 5000 })
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)))
    expect(result.current[0]).toBeUndefined()
  })
})
