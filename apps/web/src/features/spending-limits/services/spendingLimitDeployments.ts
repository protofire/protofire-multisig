/**
 * Lightweight spending limit deployment utilities.
 *
 * This file only imports from @safe-global/safe-modules-deployments (lightweight).
 * Use this for address checking in utility files that are loaded everywhere.
 * Use spendingLimitContracts.ts for actual contract interactions (lazy-loaded features).
 */
import { getAllowanceModuleDeployment } from '@safe-global/safe-modules-deployments'
import { type SafeState } from '@safe-global/store/gateway/AUTO_GENERATED/safes'
import { sameAddress } from '@safe-global/utils/utils/addresses'
import semverSatisfies from 'semver/functions/satisfies'

enum ALLOWANCE_MODULE_VERSIONS {
  '0.1.0' = '0.1.0',
  '0.1.1' = '0.1.1',
  '1.0.0' = '1.0.0',
}

const ALL_VERSIONS = [
  ALLOWANCE_MODULE_VERSIONS['0.1.0'],
  ALLOWANCE_MODULE_VERSIONS['0.1.1'],
  ALLOWANCE_MODULE_VERSIONS['1.0.0'],
]

const LATEST_FIRST_VERSIONS = [...ALL_VERSIONS].reverse()

// v1.0.0 calls execTransactionFromModuleReturnData, which only exists on Safe >= 1.1.1
const MIN_SAFE_VERSION: Partial<Record<ALLOWANCE_MODULE_VERSIONS, string>> = {
  [ALLOWANCE_MODULE_VERSIONS['1.0.0']]: '>=1.1.1',
}

const isCompatibleWithSafe = (moduleVersion: ALLOWANCE_MODULE_VERSIONS, safeVersion: string): boolean => {
  const range = MIN_SAFE_VERSION[moduleVersion]
  return !range || semverSatisfies(safeVersion, range)
}

export const getDeployment = (chainId: string, modules: SafeState['modules']) => {
  if (!modules?.length) return
  for (const version of ALL_VERSIONS) {
    const deployment = getAllowanceModuleDeployment({ network: chainId, version })
    if (!deployment) continue
    const deploymentAddress = deployment?.networkAddresses[chainId]
    const isMatch = modules?.some((address) => sameAddress(address.value, deploymentAddress))
    if (isMatch) return deployment
  }
}

export const getLatestSpendingLimitAddress = (chainId: string, safeVersion: string): string | undefined => {
  return LATEST_FIRST_VERSIONS.filter((moduleVersion) => isCompatibleWithSafe(moduleVersion, safeVersion))
    .map((version) => getAllowanceModuleDeployment({ network: chainId, version })?.networkAddresses[chainId])
    .find(Boolean)
}

export const getDeployedSpendingLimitModuleAddress = (
  chainId: string,
  modules: SafeState['modules'],
): string | undefined => {
  const deployment = getDeployment(chainId, modules)
  return deployment?.networkAddresses[chainId]
}
