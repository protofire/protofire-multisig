import { Contract, dataSlice, getAddress, type JsonRpcProvider } from 'ethers'
import { identifyOfficialFallbackHandler } from '@safe-global/utils/services/contracts/deployments'
import semverSatisfies from 'semver/functions/satisfies'
import type { AddressInfo } from '@safe-global/store/gateway/AUTO_GENERATED/safes'
import useAsync from '@safe-global/utils/hooks/useAsync'
import useSafeInfo from '@/hooks/useSafeInfo'
import { useWeb3ReadOnly } from '@/hooks/wallets/web3'
import { isSmartContractWallet } from '@/utils/wallets'

const SAFE_VERSION_ABI = ['function VERSION() view returns (string)']

// keccak256("fallback_manager.handler.address")
const FALLBACK_HANDLER_STORAGE_SLOT = '0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5'

// Safes from 1.3.0 on expose the updated EIP-1271 `isValidSignature(bytes32,bytes)` via their fallback handler
const UPDATED_EIP1271_SAFE_VERSION = '>=1.3.0'

// A Safe owner signs only through its fallback handler, so it must also have an official one set
const isUpdatedEip1271Safe = async (address: string, chainId: string, provider: JsonRpcProvider): Promise<boolean> => {
  try {
    const [version, handlerSlot]: [string, string] = await Promise.all([
      new Contract(address, SAFE_VERSION_ABI, provider).VERSION(),
      provider.getStorage(address, FALLBACK_HANDLER_STORAGE_SLOT),
    ])
    const handler = getAddress(dataSlice(handlerSlot, 12))
    return semverSatisfies(version, UPDATED_EIP1271_SAFE_VERSION) && !!identifyOfficialFallbackHandler(handler, chainId)
  } catch {
    return false
  }
}

/**
 * Returns the owners that are smart contracts but not Safes (>= 1.3.0 with an official fallback
 * handler) known to support the updated EIP-1271 interface. Safe 1.5.0 validates contract
 * signatures only through that interface, so such owners may no longer be able to sign after the update.
 */
export const getEip1271IncompatibleOwners = async (
  chainId: string,
  owners: AddressInfo[],
  provider: JsonRpcProvider,
): Promise<string[]> => {
  const results = await Promise.all(
    owners.map(async ({ value }) => {
      // An owner that cannot be checked is reported rather than silently hiding the warning
      const isContract = await isSmartContractWallet(chainId, value).catch(() => true)
      return isContract && !(await isUpdatedEip1271Safe(value, chainId, provider)) ? value : undefined
    }),
  )
  return results.filter((owner): owner is string => owner !== undefined)
}

export const useEip1271IncompatibleOwners = (): string[] | undefined => {
  const { safe } = useSafeInfo()
  const provider = useWeb3ReadOnly()

  const [owners] = useAsync(() => {
    if (!provider) return
    return getEip1271IncompatibleOwners(safe.chainId, safe.owners, provider)
  }, [safe.chainId, safe.owners, provider])

  return owners
}
