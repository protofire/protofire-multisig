import { isAddress, isHexString, MaxUint256 } from 'ethers'
import isString from 'lodash/isString'
import type { PrivateSafeTxData, PrivateTxRecord, PrivateTxSignature } from '../types'

const MAX_AMOUNT_DIGITS = 78
export const MAX_CHAIN_ID_DIGITS = 20
export const SAFE_VERSION_REGEX = /^\d+\.\d+\.\d+(\+L2)?$/
const SIGNATURE_BYTES = 65
const HASH_BYTES = 32
const ADDRESS_BYTES = 20

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

export const isDecimalString = (value: unknown, maxDigits: number): value is string =>
  typeof value === 'string' && value.length <= maxDigits && /^\d+$/.test(value)

export const isAmount = (value: unknown): value is string =>
  isDecimalString(value, MAX_AMOUNT_DIGITS) && BigInt(value) <= MaxUint256

export const isHex = (value: unknown): value is string => isHexString(value, true)

export const isAddressString = (value: unknown): value is string =>
  isHexString(value, ADDRESS_BYTES) && isAddress(value)

const isSignatureHex = (value: unknown): value is string => isHexString(value, SIGNATURE_BYTES)

export const isSignature = (value: unknown): value is PrivateTxSignature =>
  isRecord(value) && isAddressString(value.signer) && isSignatureHex(value.data)

export const isTx = (value: unknown): value is PrivateSafeTxData =>
  isRecord(value) &&
  isAddressString(value.to) &&
  isAmount(value.value) &&
  isHex(value.data) &&
  (value.operation === 0 || value.operation === 1) &&
  isAmount(value.safeTxGas) &&
  isAmount(value.baseGas) &&
  isAmount(value.gasPrice) &&
  isAddressString(value.gasToken) &&
  isAddressString(value.refundReceiver) &&
  Number.isSafeInteger(value.nonce) &&
  (value.nonce as number) >= 0

const isSignatureMap = (value: unknown): value is Record<string, string> =>
  isRecord(value) &&
  Object.entries(value).every(
    ([signer, data]) => isAddressString(signer) && signer === signer.toLowerCase() && isSignatureHex(data),
  )

const isOptional = <T>(value: unknown, isValid: (item: unknown) => item is T): boolean =>
  value === undefined || isValid(value)

const isHash = (value: unknown): value is string => isHexString(value, HASH_BYTES)

const isLowercaseHash = (value: unknown): value is string => isHash(value) && value === value.toLowerCase()

export const isPrivateTxRecord = (value: unknown): value is PrivateTxRecord =>
  isRecord(value) &&
  isDecimalString(value.chainId, MAX_CHAIN_ID_DIGITS) &&
  isAddressString(value.safeAddress) &&
  typeof value.safeVersion === 'string' &&
  SAFE_VERSION_REGEX.test(value.safeVersion) &&
  isLowercaseHash(value.safeTxHash) &&
  isTx(value.tx) &&
  isSignatureMap(value.signatures) &&
  Number.isFinite(value.createdAt) &&
  isOptional(value.executionTxHash, isHash) &&
  isOptional(value.localId, isString)
