import { AbiCoder, JsonRpcProvider, ZeroAddress, id, zeroPadValue } from 'ethers'
import { getCompatibilityFallbackHandlerDeployment } from '@safe-global/safe-deployments'
import { faker } from '@faker-js/faker'
import { getEip1271IncompatibleOwners } from './useEip1271IncompatibleOwners'
import * as wallets from '@/utils/wallets'

const versionSelector = id('VERSION()').slice(0, 10)

const OFFICIAL_HANDLER =
  getCompatibilityFallbackHandlerDeployment({ version: '1.3.0', network: '1' })?.defaultAddress ?? ''

const createProvider = (versions: Record<string, string>, handlers: Record<string, string> = {}) => {
  const provider = new JsonRpcProvider()
  jest.spyOn(provider, 'call').mockImplementation(async ({ to, data }) => {
    const version = versions[String(to).toLowerCase()]
    if (data?.startsWith(versionSelector) && version) {
      return AbiCoder.defaultAbiCoder().encode(['string'], [version])
    }
    throw new Error('execution reverted')
  })
  jest
    .spyOn(provider, 'getStorage')
    .mockImplementation(async (address) =>
      zeroPadValue(handlers[String(address).toLowerCase()] ?? OFFICIAL_HANDLER, 32),
    )
  return provider
}

describe('getEip1271IncompatibleOwners', () => {
  const eoa = faker.finance.ethereumAddress()
  const legacyContract = faker.finance.ethereumAddress()
  const legacySafe = faker.finance.ethereumAddress()
  const safe130 = faker.finance.ethereumAddress()
  const safe141 = faker.finance.ethereumAddress()

  beforeEach(() => {
    jest
      .spyOn(wallets, 'isSmartContractWallet')
      .mockImplementation(async (_, address) => [legacyContract, legacySafe, safe130, safe141].includes(address))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('returns contract owners that are not Safes with the updated ERC-1271 interface', async () => {
    const provider = createProvider({
      [legacySafe.toLowerCase()]: '1.2.0',
      [safe130.toLowerCase()]: '1.3.0',
      [safe141.toLowerCase()]: '1.4.1+L2',
    })
    const owners = [eoa, legacyContract, legacySafe, safe130, safe141].map((value) => ({ value }))

    await expect(getEip1271IncompatibleOwners('1', owners, provider)).resolves.toEqual([legacyContract, legacySafe])
  })

  it('returns Safe owners without an official fallback handler', async () => {
    const provider = createProvider(
      { [safe130.toLowerCase()]: '1.3.0', [safe141.toLowerCase()]: '1.4.1' },
      { [safe130.toLowerCase()]: ZeroAddress, [safe141.toLowerCase()]: faker.finance.ethereumAddress() },
    )
    const owners = [safe130, safe141].map((value) => ({ value }))

    await expect(getEip1271IncompatibleOwners('1', owners, provider)).resolves.toEqual([safe130, safe141])
  })

  it('reports owners whose code lookup fails', async () => {
    jest.spyOn(wallets, 'isSmartContractWallet').mockRejectedValue(new Error('RPC error'))
    const provider = createProvider({ [safe141.toLowerCase()]: '1.4.1' })

    await expect(getEip1271IncompatibleOwners('1', [{ value: eoa }, { value: safe141 }], provider)).resolves.toEqual([
      eoa,
    ])
  })

  it('returns an empty list when all owners are EOAs', async () => {
    const provider = createProvider({})

    await expect(getEip1271IncompatibleOwners('1', [{ value: eoa }], provider)).resolves.toEqual([])
  })
})
