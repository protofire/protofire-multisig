import { JsonRpcProvider } from 'ethers'
import { act, renderHook, waitFor } from '@/tests/test-utils'
import { server } from '@/tests/server'
import { setWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { createSafeRpcHandler, type MockExecutionState } from '../../testing/safeRpc'
import { UNSEEN_AFTER_MISSED_POLLS, usePrivateExecutionCheck } from '../usePrivateExecutionCheck'

const RPC_URL = 'http://rpc.execution-check.test'
const HASH = `0x${'cd'.repeat(32)}`

const providers: JsonRpcProvider[] = []
const newProvider = () => {
  const provider = new JsonRpcProvider(RPC_URL, 1, { staticNetwork: true, batchMaxCount: 1 })
  providers.push(provider)
  return provider
}

const setup = (getExecution: () => MockExecutionState | undefined) => {
  server.use(
    createSafeRpcHandler(RPC_URL, '1', () => {
      const execution = getExecution()
      return {
        version: '1.4.1',
        owners: [],
        threshold: 1,
        nonce: 0,
        executions: execution ? { [HASH]: execution } : {},
      }
    }),
  )
  setWeb3ReadOnly(newProvider())

  const hook = renderHook(({ poll }) => usePrivateExecutionCheck(HASH, poll), { initialProps: { poll: 0 } })
  let poll = 0
  // ethers reuses identical in-flight requests for a short time, so wait for the check instead of the request
  const settle = (ms = 50) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)))
  const nextPoll = async () => {
    poll++
    hook.rerender({ poll })
    await settle()
  }
  return { ...hook, nextPoll, settle }
}

describe('usePrivateExecutionCheck', () => {
  afterEach(() => {
    setWeb3ReadOnly(undefined)
    providers.splice(0).forEach((provider) => provider.destroy())
  })

  it('reports a reverted execution as failed', async () => {
    const { result } = setup(() => 'reverted')

    await waitFor(() => expect(result.current).toBe('failed'))
  })

  it('reports an execution the node never saw as unseen after the threshold', async () => {
    const { result, nextPoll } = setup(() => undefined)

    for (let poll = 1; poll < UNSEEN_AFTER_MISSED_POLLS; poll++) await nextPoll()
    expect(result.current).toBeUndefined()

    await nextPoll()
    expect(result.current).toBe('unseen')
  })

  it('counts only poll ticks, not provider changes', async () => {
    const { result, settle } = setup(() => undefined)
    await settle()

    for (let change = 0; change < UNSEEN_AFTER_MISSED_POLLS + 1; change++) {
      act(() => setWeb3ReadOnly(newProvider()))
      await settle()
    }

    expect(result.current).toBeUndefined()
  })

  it('resets the missed count when the transaction shows up', async () => {
    let execution: MockExecutionState | undefined
    const { result, nextPoll, settle } = setup(() => execution)

    for (let poll = 1; poll < UNSEEN_AFTER_MISSED_POLLS; poll++) await nextPoll()
    // let the provider's short request cache expire so the change is seen
    await settle(300)
    execution = 'pending'
    await nextPoll()
    await settle(300)
    execution = undefined
    for (let poll = 1; poll < UNSEEN_AFTER_MISSED_POLLS; poll++) await nextPoll()

    expect(result.current).toBeUndefined()
  })
})
