const PRIVATE_TX_ID_PREFIX = 'private_'

export const toPrivateTxId = (safeAddress: string, safeTxHash: string): string =>
  `${PRIVATE_TX_ID_PREFIX}${safeAddress}_${safeTxHash}`

export const isPrivateTxId = (id?: string): boolean => !!id && id.startsWith(PRIVATE_TX_ID_PREFIX)
