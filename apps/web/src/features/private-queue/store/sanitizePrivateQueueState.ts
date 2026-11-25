import isEqual from 'lodash/isEqual'
import mapValues from 'lodash/mapValues'
import pickBy from 'lodash/pickBy'
import { PRIVATE_QUEUE_MODES, type PrivateQueueMode, type PrivateTxRecord } from '../types'
import {
  isAddressString,
  isDecimalString,
  isPrivateTxRecord,
  isRecord,
  MAX_CHAIN_ID_DIGITS,
} from '../services/payloadValidation'
import { parseSafeKey, privateSafeKey } from '../utils/safeKey'
import type { PrivateQueueState } from './privateQueueSlice'

type TxBuckets = PrivateQueueState['txs']

const isSafeKey = (key: string): boolean => {
  const { chainId, safeAddress } = parseSafeKey(key)
  return (
    isDecimalString(chainId, MAX_CHAIN_ID_DIGITS) &&
    isAddressString(safeAddress) &&
    privateSafeKey(chainId, safeAddress) === key
  )
}

const isPrivateQueueMode = (value: unknown): value is PrivateQueueMode =>
  PRIVATE_QUEUE_MODES.some((mode) => mode === value)

const pickValid = <T>(value: unknown, isValid: (item: unknown, key: string) => item is T): Record<string, T> =>
  isRecord(value) ? pickBy(value, isValid) : {}

const sanitizeModes = (modes: unknown): Record<string, PrivateQueueMode> =>
  pickValid(modes, (mode, key): mode is PrivateQueueMode => isSafeKey(key) && isPrivateQueueMode(mode))

const sanitizeBucket = (bucket: Record<string, unknown>, safeKey: string): Record<string, PrivateTxRecord> =>
  pickValid(
    bucket,
    (record, hash): record is PrivateTxRecord =>
      isPrivateTxRecord(record) &&
      record.safeTxHash === hash &&
      privateSafeKey(record.chainId, record.safeAddress) === safeKey,
  )

const sanitizeTxs = (txs: unknown): TxBuckets =>
  mapValues(
    pickValid(txs, (bucket, key): bucket is Record<string, unknown> => isSafeKey(key) && isRecord(bucket)),
    sanitizeBucket,
  )

/**
 * Validates the persisted private queue state entry by entry. Invalid entries are dropped,
 * valid modes and records are kept, so one broken record does not erase the collected signatures.
 */
export const sanitizePrivateQueueState = (value: unknown): PrivateQueueState => {
  const sanitized: PrivateQueueState = isRecord(value)
    ? { modes: sanitizeModes(value.modes), txs: sanitizeTxs(value.txs) }
    : { modes: {}, txs: {} }

  if (value !== undefined && !isEqual(value, sanitized)) {
    console.warn('Private queue: dropped invalid entries from the stored state')
  }
  return sanitized
}
