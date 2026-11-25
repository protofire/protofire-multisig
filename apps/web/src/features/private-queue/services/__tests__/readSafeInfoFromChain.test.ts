import { http, HttpResponse } from 'msw'
import { Interface, JsonRpcProvider, getAddress, ZeroAddress, zeroPadValue } from 'ethers'
import { faker } from '@faker-js/faker'
import { getSafeSingletonDeployments } from '@safe-global/safe-deployments'
import { server } from '@/tests/server'
import { readSafeInfoFromChain } from '../readSafeInfoFromChain'

const SAFE_ABI = new Interface([
  'function VERSION() view returns (string)',
  'function getOwners() view returns (address[])',
  'function getThreshold() view returns (uint256)',
  'function nonce() view returns (uint256)',
  'function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)',
])

const RPC_URL = 'http://rpc.test.local'
const GUARD_SLOT = '0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8'
const HANDLER_SLOT = '0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5'
const ZERO_WORD = zeroPadValue('0x', 32)

const toWord = (address: string) => zeroPadValue(address, 32)

type ChainState = {
  version: string
  owners: string[]
  threshold: number
  nonce: number
  modules: string[]
  singleton: string
  guard: string
  handler: string
  modulesPerPage?: number
}

const mockRpc = (state: ChainState) => {
  const storage: Record<string, string> = {
    '0x0': toWord(state.singleton),
    [GUARD_SLOT]: toWord(state.guard),
    [HANDLER_SLOT]: toWord(state.handler),
  }
  const answer = (method: string, params: unknown[]): string => {
    if (method === 'eth_getStorageAt') {
      const slot = BigInt(params[1] as string) === BigInt(0) ? '0x0' : (params[1] as string)
      return storage[slot] ?? ZERO_WORD
    }
    if (method === 'eth_call') {
      const { data } = params[0] as { data: string }
      const fn = SAFE_ABI.getFunction(data.slice(0, 10))
      const pagedModules = (): unknown[] => {
        const [start] = SAFE_ABI.decodeFunctionData(fn!, data)
        const from = BigInt(start) === BigInt(1) ? 0 : state.modules.findIndex((m) => m === start) + 1
        const size = state.modulesPerPage ?? state.modules.length
        const page = state.modules.slice(from, from + size)
        const hasMore = from + size < state.modules.length
        return [page, hasMore ? page[page.length - 1] : '0x0000000000000000000000000000000000000001']
      }
      const results: Record<string, unknown[]> = {
        VERSION: [state.version],
        getOwners: [state.owners],
        getThreshold: [state.threshold],
        nonce: [state.nonce],
      }
      return SAFE_ABI.encodeFunctionResult(fn!, fn!.name === 'getModulesPaginated' ? pagedModules() : results[fn!.name])
    }
    throw new Error(`Unexpected RPC method ${method}`)
  }
  const respond = (req: { id: number; method: string; params: unknown[] }) => ({
    jsonrpc: '2.0',
    id: req.id,
    result: answer(req.method, req.params),
  })
  server.use(
    http.post(RPC_URL, async ({ request }) => {
      const body = await request.json()
      return HttpResponse.json(Array.isArray(body) ? body.map(respond) : respond(body as Parameters<typeof respond>[0]))
    }),
  )
}

const createProvider = () => new JsonRpcProvider(RPC_URL, 1, { staticNetwork: true, batchMaxCount: 1 })

describe('readSafeInfoFromChain', () => {
  const safeAddress = faker.finance.ethereumAddress()
  const owners = [faker.finance.ethereumAddress(), faker.finance.ethereumAddress()]
  const [singleton] = [getSafeSingletonDeployments({ version: '1.3.0', network: '1' })!.networkAddresses['1']].flat()
  const base: ChainState = {
    version: '1.3.0',
    owners,
    threshold: 2,
    nonce: 7,
    modules: [],
    singleton,
    guard: ZeroAddress,
    handler: ZeroAddress,
  }

  it('reads owners, threshold, nonce and version from chain', async () => {
    mockRpc(base)
    const info = await readSafeInfoFromChain(createProvider(), '1', safeAddress)

    expect(info.owners.map((o) => o.value.toLowerCase())).toEqual(owners.map((o) => o.toLowerCase()))
    expect(info.threshold).toBe(2)
    expect(info.nonce).toBe(7)
    expect(info.version).toBe('1.3.0')
    expect(info.deployed).toBe(true)
    expect(info.chainId).toBe('1')
    expect(info.address.value.toLowerCase()).toBe(safeAddress.toLowerCase())
  })

  it('returns null guard and fallback handler for zero slots and null tags', async () => {
    mockRpc(base)
    const info = await readSafeInfoFromChain(createProvider(), '1', safeAddress)

    expect(info.guard).toBeNull()
    expect(info.fallbackHandler).toBeNull()
    expect(info.modules).toBeNull()
    expect(info.txQueuedTag).toBeNull()
    expect(info.txHistoryTag).toBeNull()
    expect(info.collectiblesTag).toBeNull()
    expect(info.messagesTag).toBeNull()
  })

  it('returns guard, fallback handler and modules when set', async () => {
    const guard = faker.finance.ethereumAddress()
    const handler = faker.finance.ethereumAddress()
    const moduleAddress = faker.finance.ethereumAddress()
    mockRpc({ ...base, guard, handler, modules: [moduleAddress] })
    const info = await readSafeInfoFromChain(createProvider(), '1', safeAddress)

    expect(info.guard?.value.toLowerCase()).toBe(guard.toLowerCase())
    expect(info.fallbackHandler?.value.toLowerCase()).toBe(handler.toLowerCase())
    expect(info.modules?.map((m) => m.value.toLowerCase())).toEqual([moduleAddress.toLowerCase()])
  })

  it('follows module pagination across pages', async () => {
    const modules = [1, 2, 3].map(() => getAddress(faker.finance.ethereumAddress()))
    mockRpc({ ...base, modules, modulesPerPage: 2 })
    const info = await readSafeInfoFromChain(createProvider(), '1', safeAddress)

    expect(info.modules?.map((m) => m.value)).toEqual(modules)
  })

  it('marks a known singleton as UP_TO_DATE and an unknown one as UNKNOWN', async () => {
    mockRpc(base)
    expect((await readSafeInfoFromChain(createProvider(), '1', safeAddress)).implementationVersionState).toBe(
      'UP_TO_DATE',
    )
    expect((await readSafeInfoFromChain(createProvider(), '1', safeAddress)).implementation.value.toLowerCase()).toBe(
      singleton.toLowerCase(),
    )

    mockRpc({ ...base, singleton: faker.finance.ethereumAddress() })
    expect((await readSafeInfoFromChain(createProvider(), '1', safeAddress)).implementationVersionState).toBe('UNKNOWN')
  })

  it('rejects when the RPC fails', async () => {
    server.use(http.post(RPC_URL, () => HttpResponse.json({ error: 'down' }, { status: 503 })))
    await expect(readSafeInfoFromChain(createProvider(), '1', safeAddress)).rejects.toBeDefined()
  })
})
