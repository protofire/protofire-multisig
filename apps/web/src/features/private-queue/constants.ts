import { MAX_DECOMPRESSION_RATIO } from '@/utils/fragmentCodec'

export const MAX_PRIVATE_LINK_LENGTH = 200_000
export const MAX_PRIVATE_JSON_LENGTH = MAX_PRIVATE_LINK_LENGTH * MAX_DECOMPRESSION_RATIO
export const MESSENGER_SAFE_LINK_LENGTH = 4_000
export const PUBLIC_MEMPOOL_CHAIN_IDS = ['1', '56', '137', '43114']
export const PRIVATE_QUEUE_UNAVAILABLE = 'Private queue is not available on this network.'
export const STALE_EXECUTE_CAPTION = 'Execute is unavailable while the Safe data is out of date.'
