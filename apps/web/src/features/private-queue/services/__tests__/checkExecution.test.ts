import { JsonRpcProvider } from 'ethers'
import { server } from '@/tests/server'
import { createSafeRpcHandler, type MockExecutionState } from '../../testing/safeRpc'
import { checkExecution } from '../checkExecution'

const RPC_URL = 'http://rpc.check-execution.test'
const HASH = `0x${'ab'.repeat(32)}`

describe('checkExecution', () => {
  let provider: JsonRpcProvider

  const lookup = (execution?: MockExecutionState) => {
    server.use(
      createSafeRpcHandler(RPC_URL, '1', {
        version: '1.4.1',
        owners: [],
        threshold: 1,
        nonce: 0,
        executions: execution ? { [HASH]: execution } : {},
      }),
    )
    provider = new JsonRpcProvider(RPC_URL, 1, { staticNetwork: true, batchMaxCount: 1 })
    return checkExecution(provider, HASH)
  }

  afterEach(() => provider?.destroy())

  it.each([
    ['success', 'mined'],
    ['reverted', 'failed'],
    ['pending', 'pending'],
    [undefined, 'missing'],
  ] as const)('reports a %s execution as %s', async (execution, expected) => {
    await expect(lookup(execution)).resolves.toBe(expected)
  })
})
