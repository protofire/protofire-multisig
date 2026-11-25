import { http, HttpResponse } from 'msw'
import { Interface, toBeHex, zeroPadValue } from 'ethers'

export type MockExecutionState = 'success' | 'reverted' | 'pending'

export type MockSafeChainState = {
  version: string
  owners: string[]
  threshold: number
  nonce: number
  /** Execution transactions known to the node, by hash. Unknown hashes have neither a receipt nor a transaction. */
  executions?: Record<string, MockExecutionState>
  /** Pending transaction count of any wallet */
  walletNonce?: number
}

type RpcRequest = { id: number; method: string; params: unknown[] }

const SAFE_ABI = new Interface([
  'function VERSION() view returns (string)',
  'function getOwners() view returns (address[])',
  'function getThreshold() view returns (uint256)',
  'function nonce() view returns (uint256)',
  'function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)',
])

const SENTINEL_ADDRESS = '0x0000000000000000000000000000000000000001'
const ZERO_WORD = zeroPadValue('0x', 32)

const encodeSafeCall = (state: MockSafeChainState, data: string): string => {
  const fn = SAFE_ABI.getFunction(data.slice(0, 10))
  if (!fn) throw new Error(`Unexpected Safe call ${data.slice(0, 10)}`)

  const results: Record<string, unknown[]> = {
    VERSION: [state.version],
    getOwners: [state.owners],
    getThreshold: [state.threshold],
    nonce: [state.nonce],
    getModulesPaginated: [[], SENTINEL_ADDRESS],
  }
  return SAFE_ABI.encodeFunctionResult(fn, results[fn.name])
}

const ADDRESS = '0x0000000000000000000000000000000000000002'
const ONE_WORD = zeroPadValue('0x01', 32)

const mockReceipt = (hash: string, isSuccess: boolean) => ({
  transactionHash: hash,
  transactionIndex: '0x0',
  blockHash: ONE_WORD,
  blockNumber: '0x1',
  from: ADDRESS,
  to: ADDRESS,
  contractAddress: null,
  cumulativeGasUsed: '0x5208',
  gasUsed: '0x5208',
  effectiveGasPrice: '0x1',
  logs: [],
  logsBloom: `0x${'00'.repeat(256)}`,
  status: isSuccess ? '0x1' : '0x0',
  type: '0x0',
})

const mockPendingTransaction = (hash: string, chainId: string) => ({
  hash,
  blockHash: null,
  blockNumber: null,
  transactionIndex: null,
  from: ADDRESS,
  to: ADDRESS,
  gas: '0x5208',
  gasPrice: '0x1',
  input: '0x',
  nonce: '0x0',
  value: '0x0',
  type: '0x0',
  chainId: toBeHex(BigInt(chainId)),
  v: '0x1b',
  r: ONE_WORD,
  s: ONE_WORD,
})

const answerExecution = (state: MockSafeChainState, chainId: string, method: string, hash: string) => {
  const execution = state.executions?.[hash]
  if (method === 'eth_getTransactionReceipt') {
    return execution === 'success' || execution === 'reverted' ? mockReceipt(hash, execution === 'success') : null
  }
  return execution ? mockPendingTransaction(hash, chainId) : null
}

const answer = (state: MockSafeChainState, chainId: string, { method, params }: RpcRequest): unknown => {
  switch (method) {
    case 'eth_getTransactionReceipt':
    case 'eth_getTransactionByHash':
      return answerExecution(state, chainId, method, params[0] as string)
    case 'eth_chainId':
      return toBeHex(BigInt(chainId))
    case 'eth_getTransactionCount':
      return toBeHex(state.walletNonce ?? 0)
    case 'eth_getStorageAt':
      return ZERO_WORD
    case 'eth_call':
      return encodeSafeCall(state, (params[0] as { data: string }).data)
    default:
      throw new Error(`Unexpected RPC method ${method}`)
  }
}

/**
 * MSW handler that answers the JSON-RPC reads of `readSafeInfoFromChain` for a single Safe.
 * Pass a getter to change the on-chain state between polls.
 */
export const createSafeRpcHandler = (
  rpcUrl: string,
  chainId: string,
  state: MockSafeChainState | (() => MockSafeChainState),
) => {
  const getState = typeof state === 'function' ? state : () => state
  const respond = (request: RpcRequest) => ({
    jsonrpc: '2.0',
    id: request.id,
    result: answer(getState(), chainId, request),
  })

  return http.post(rpcUrl, async ({ request }) => {
    const body = (await request.json()) as RpcRequest | RpcRequest[]
    return HttpResponse.json(Array.isArray(body) ? body.map(respond) : respond(body))
  })
}
