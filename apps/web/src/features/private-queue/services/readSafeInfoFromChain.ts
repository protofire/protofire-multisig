import { Interface, ZeroAddress, getAddress, zeroPadValue, type JsonRpcProvider } from 'ethers'
import { getSafeL2SingletonDeployments, getSafeSingletonDeployments } from '@safe-global/safe-deployments'
import type { ExtendedSafeInfo } from '@safe-global/store/slices/SafeInfo/types'
import type { AddressInfo } from '@safe-global/store/gateway/AUTO_GENERATED/safes'
import { sameAddress } from '@safe-global/utils/utils/addresses'

const SAFE_INTERFACE = new Interface([
  'function VERSION() view returns (string)',
  'function getOwners() view returns (address[])',
  'function getThreshold() view returns (uint256)',
  'function nonce() view returns (uint256)',
  'function getModulesPaginated(address start, uint256 pageSize) view returns (address[] array, address next)',
])

const SENTINEL_ADDRESS = '0x0000000000000000000000000000000000000001'
const MODULES_PAGE_SIZE = 50
const MAX_MODULE_PAGES = 10
const GUARD_STORAGE_SLOT = '0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8'
const FALLBACK_HANDLER_STORAGE_SLOT = '0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5'
const SINGLETON_STORAGE_SLOT = zeroPadValue('0x00', 32)

const toAddressInfo = (value: string): AddressInfo => ({ value: getAddress(value) })

const callSafe = async (provider: JsonRpcProvider, safeAddress: string, fn: string, args: unknown[] = []) => {
  const data = SAFE_INTERFACE.encodeFunctionData(fn, args)
  const result = await provider.call({ to: safeAddress, data })
  return SAFE_INTERFACE.decodeFunctionResult(fn, result)
}

const readAddressSlot = async (provider: JsonRpcProvider, safeAddress: string, slot: string): Promise<string> => {
  const word = await provider.getStorage(safeAddress, slot)
  return getAddress(`0x${word.slice(-40)}`)
}

const toOptionalAddressInfo = (address: string): AddressInfo | null =>
  sameAddress(address, ZeroAddress) ? null : toAddressInfo(address)

const toAddressList = (addresses: string | string[] | undefined): string[] =>
  addresses === undefined ? [] : Array.isArray(addresses) ? addresses : [addresses]

const isKnownSingleton = (singleton: string, version: string, chainId: string): boolean =>
  [getSafeSingletonDeployments, getSafeL2SingletonDeployments]
    .flatMap((getDeployments) =>
      toAddressList(getDeployments({ version, network: chainId })?.networkAddresses[chainId]),
    )
    .some((address) => sameAddress(address, singleton))

const readModules = async (provider: JsonRpcProvider, safeAddress: string): Promise<string[]> => {
  const modules: string[] = []
  let start = SENTINEL_ADDRESS
  for (let page = 0; page < MAX_MODULE_PAGES; page++) {
    const [array, next] = await callSafe(provider, safeAddress, 'getModulesPaginated', [start, MODULES_PAGE_SIZE])
    modules.push(...(array as string[]))
    if (sameAddress(next, SENTINEL_ADDRESS) || sameAddress(next, ZeroAddress)) break
    start = next
  }
  return modules
}

export const readSafeInfoFromChain = async (
  provider: JsonRpcProvider,
  chainId: string,
  safeAddress: string,
): Promise<ExtendedSafeInfo> => {
  const [[version], [owners], [threshold], [nonce], modules, singleton, guard, fallbackHandler] = await Promise.all([
    callSafe(provider, safeAddress, 'VERSION'),
    callSafe(provider, safeAddress, 'getOwners'),
    callSafe(provider, safeAddress, 'getThreshold'),
    callSafe(provider, safeAddress, 'nonce'),
    readModules(provider, safeAddress),
    readAddressSlot(provider, safeAddress, SINGLETON_STORAGE_SLOT),
    readAddressSlot(provider, safeAddress, GUARD_STORAGE_SLOT),
    readAddressSlot(provider, safeAddress, FALLBACK_HANDLER_STORAGE_SLOT),
  ])

  return {
    address: toAddressInfo(safeAddress),
    chainId,
    nonce: Number(nonce),
    threshold: Number(threshold),
    owners: (owners as string[]).map(toAddressInfo),
    implementation: toAddressInfo(singleton),
    implementationVersionState: isKnownSingleton(singleton, version, chainId) ? 'UP_TO_DATE' : 'UNKNOWN',
    modules: modules.length > 0 ? modules.map(toAddressInfo) : null,
    fallbackHandler: toOptionalAddressInfo(fallbackHandler),
    guard: toOptionalAddressInfo(guard),
    version,
    deployed: true,
    txQueuedTag: null,
    txHistoryTag: null,
    collectiblesTag: null,
    messagesTag: null,
  }
}
