import { checksumAddress, parsePrefixedAddress } from '@safe-global/utils/utils/addresses'

export const privateSafeKey = (chainId: string, safeAddress: string): string =>
  `${chainId}:${checksumAddress(safeAddress)}`

export const parseSafeKey = (key: string): { chainId: string; safeAddress: string } => {
  const { prefix = '', address } = parsePrefixedAddress(key)
  return { chainId: prefix, safeAddress: address }
}
