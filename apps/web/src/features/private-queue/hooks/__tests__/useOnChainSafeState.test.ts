import { JsonRpcProvider, Wallet } from 'ethers'
import { renderHook, waitFor } from '@/tests/test-utils'
import { server } from '@/tests/server'
import { setWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { createSafeRpcHandler, type MockSafeChainState } from '../../testing/safeRpc'
import { useOnChainSafeState } from '../useOnChainSafeState'

const OWNER = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'
const OTHER_SAFE = '0x1111111111111111111111111111111111111111'
const RPC_URL = 'http://rpc.onchain-state.test'

let provider: JsonRpcProvider | undefined

const setup = (getState: () => MockSafeChainState) => {
  window.history.replaceState(null, '', `/transactions/private?safe=eth:${SAFE}`)
  let requestCount = 0
  server.use(
    createSafeRpcHandler(RPC_URL, '1', () => {
      requestCount++
      return getState()
    }),
  )
  provider = new JsonRpcProvider(RPC_URL, 1, { staticNetwork: true, batchMaxCount: 1 })
  setWeb3ReadOnly(provider)
  return { requestCount: () => requestCount }
}

const state = (nonce: number): MockSafeChainState => ({
  version: '1.4.1',
  owners: [OWNER.address],
  threshold: 1,
  nonce,
})

describe('useOnChainSafeState', () => {
  afterEach(() => {
    setWeb3ReadOnly(undefined)
    provider?.destroy()
  })

  it('reads the Safe from the read-only provider', async () => {
    setup(() => state(4))

    const { result } = renderHook(() => useOnChainSafeState('1', SAFE))

    await waitFor(() => expect(result.current[0]?.nonce).toBe(4))
    expect(result.current[0]?.owners.map(({ value }) => value)).toEqual([OWNER.address])
  })

  it('does not read when the requested chain is not the current chain', async () => {
    const { requestCount } = setup(() => state(4))

    const { result } = renderHook(() => useOnChainSafeState('100', SAFE))

    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(result.current[0]).toBeUndefined()
    expect(requestCount()).toBe(0)
  })

  it('polls the Safe state', async () => {
    let nonce = 4
    setup(() => state(nonce))

    const { result } = renderHook(() => useOnChainSafeState('1', SAFE, 20))
    await waitFor(() => expect(result.current[0]?.nonce).toBe(4))

    nonce = 5
    await waitFor(() => expect(result.current[0]?.nonce).toBe(5))
  })

  it('keeps the last state and reports the error when a poll fails', async () => {
    let isDown = false
    setup(() => {
      if (isDown) throw new Error('rpc down')
      return state(4)
    })

    const { result } = renderHook(() => useOnChainSafeState('1', SAFE, 20))
    await waitFor(() => expect(result.current[0]?.nonce).toBe(4))

    isDown = true
    await waitFor(() => expect(result.current[1]).toBeDefined())
    expect(result.current[0]?.nonce).toBe(4)
  })

  it('drops the previous Safe state when the Safe changes', async () => {
    setup(() => state(4))

    const { result, rerender } = renderHook(({ address }) => useOnChainSafeState('1', address), {
      initialProps: { address: SAFE },
    })
    await waitFor(() => expect(result.current[0]?.nonce).toBe(4))

    rerender({ address: OTHER_SAFE })

    expect(result.current[0]).toBeUndefined()
    await waitFor(() => expect(result.current[0]?.address.value).toBe(OTHER_SAFE))
  })
})
