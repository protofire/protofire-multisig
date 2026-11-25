import semverSatisfies from 'semver/functions/satisfies'

const L2_SUFFIX = /\+L2$/
const MIN_PRIVATE_QUEUE_SAFE_VERSION = '1.3.0'

export const stripL2Suffix = (safeVersion: string): string => safeVersion.replace(L2_SUFFIX, '')

export const isPrivateQueueSupportedVersion = (safeVersion?: string | null): boolean =>
  !!safeVersion && semverSatisfies(stripL2Suffix(safeVersion), `>=${MIN_PRIVATE_QUEUE_SAFE_VERSION}`)
