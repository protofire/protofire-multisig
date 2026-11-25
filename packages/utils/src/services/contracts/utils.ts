import { isTronChain } from '@safe-global/utils/utils/chains'
import semverSatisfies from 'semver/functions/satisfies'
import type { SafeVersion } from '@safe-global/types-kit'
import { invariant } from '@safe-global/utils/utils/helpers'
import type { SafeState } from '@safe-global/store/gateway/AUTO_GENERATED/safes'

export const SAFE_VERSIONS: SafeVersion[] = ['1.5.0', '1.4.1', '1.3.0', '1.2.0', '1.1.1', '1.0.0']

export const isLegacyVersion = (safeVersion: string): boolean => {
  const LEGACY_VERSION = '<1.3.0'
  return semverSatisfies(safeVersion, LEGACY_VERSION)
}
export const isValidSafeVersion = (safeVersion?: SafeState['version']): safeVersion is SafeVersion => {
  return !!safeVersion && SAFE_VERSIONS.some((version) => semverSatisfies(safeVersion, version))
}

// `assert` does not work with arrow functions
export function assertValidSafeVersion<T extends SafeState['version']>(safeVersion?: T): asserts safeVersion {
  return invariant(isValidSafeVersion(safeVersion), `${safeVersion} is not a valid Safe account version`)
}

// The Tron 1.5.0 fork uses the compatible 1.4.1 ABI and addresses in the Protocol Kit.
// Keep the actual deployed version in Safe state and scope this to contract lookup.
export const getSafeAbiVersion = (safeVersion: SafeState['version'], chainId?: string): SafeState['version'] => {
  if (!safeVersion || chainId === undefined || !isTronChain(chainId)) return safeVersion

  const [version, metadata] = safeVersion.split('+')
  if (version !== '1.5.0') return safeVersion

  return metadata ? `1.4.1+${metadata}` : '1.4.1'
}
