import semverSatisfies from 'semver/functions/satisfies'
import type { SafeVersion } from '@safe-global/types-kit'
import type { Chain } from '@safe-global/store/gateway/AUTO_GENERATED/chains'
import { getSafeSingletonDeployment } from '@safe-global/safe-deployments'
import { getLatestSafeVersion } from '@safe-global/utils/utils/chains'
import { isSafeDeploymentsChain } from '@safe-global/utils/services/contracts/deployments'

const CREATION_SAFE_VERSIONS: SafeVersion[] = ['1.5.0', '1.4.1', '1.3.0']

const isDeployedOnChain = (version: SafeVersion, chainId: string | undefined): boolean =>
  !chainId ||
  !isSafeDeploymentsChain(chainId) ||
  Boolean(getSafeSingletonDeployment({ version, network: chainId, released: true }))

export const getCreationSafeVersions = (
  chain: Pick<Chain, 'recommendedMasterCopyVersion' | 'chainId'> | undefined,
): SafeVersion[] => {
  const latestVersion = getLatestSafeVersion(chain)
  return CREATION_SAFE_VERSIONS.filter(
    (version) => semverSatisfies(version, `<=${latestVersion}`) && isDeployedOnChain(version, chain?.chainId),
  )
}
