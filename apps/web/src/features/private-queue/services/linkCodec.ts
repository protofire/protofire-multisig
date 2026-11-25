import { decodeGzipBase64Url, encodeGzipBase64Url, FragmentCodecError } from '@/utils/fragmentCodec'
import { MAX_PRIVATE_JSON_LENGTH, MAX_PRIVATE_LINK_LENGTH } from '../constants'
import type { PrivateTxLinkPayload, PrivateTxSignature } from '../types'
import {
  isAddressString,
  isDecimalString,
  isRecord,
  isSignature,
  isTx,
  MAX_CHAIN_ID_DIGITS,
  SAFE_VERSION_REGEX,
} from './payloadValidation'

export type PrivateTxLinkErrorReason = 'unsupported-version' | 'malformed' | 'too-large' | 'invalid-fields'

export class PrivateTxLinkError extends Error {
  public readonly reason: PrivateTxLinkErrorReason

  constructor(reason: PrivateTxLinkErrorReason) {
    super(`Invalid private transaction link: ${reason}`)
    this.reason = reason
  }
}

const LINK_VERSION = 'v1'

const hasUniqueSigners = (signatures: PrivateTxSignature[]): boolean =>
  new Set(signatures.map(({ signer }) => signer.toLowerCase())).size === signatures.length

const isPayload = (value: unknown): value is PrivateTxLinkPayload =>
  isRecord(value) &&
  value.v === 1 &&
  isDecimalString(value.chainId, MAX_CHAIN_ID_DIGITS) &&
  isAddressString(value.safe) &&
  typeof value.safeVersion === 'string' &&
  SAFE_VERSION_REGEX.test(value.safeVersion) &&
  isTx(value.tx) &&
  Array.isArray(value.signatures) &&
  value.signatures.every(isSignature) &&
  hasUniqueSigners(value.signatures)

const sanitize = (p: PrivateTxLinkPayload): PrivateTxLinkPayload => ({
  v: 1,
  chainId: p.chainId,
  safe: p.safe,
  safeVersion: p.safeVersion,
  tx: {
    to: p.tx.to,
    value: p.tx.value,
    data: p.tx.data,
    operation: p.tx.operation,
    safeTxGas: p.tx.safeTxGas,
    baseGas: p.tx.baseGas,
    gasPrice: p.tx.gasPrice,
    gasToken: p.tx.gasToken,
    refundReceiver: p.tx.refundReceiver,
    nonce: p.tx.nonce,
  },
  signatures: p.signatures.map(({ signer, data }) => ({ signer, data })),
})

export const encodePrivateTxLink = async (payload: PrivateTxLinkPayload): Promise<string> =>
  `${LINK_VERSION}.${await encodeGzipBase64Url(payload)}`

export const buildPrivateTxShareUrl = (origin: string, chainShortName: string, fragment: string): string =>
  `${origin}/private-queue/import?chain=${chainShortName}#${fragment}`

export const payloadToJson = (payload: PrivateTxLinkPayload): string => JSON.stringify(payload, null, 2)

const extractFragment = (input: string): string => {
  const hashIndex = input.indexOf('#')
  return hashIndex === -1 ? input : input.slice(hashIndex + 1)
}

const parseJsonText = (text: string): unknown => {
  if (text.length > MAX_PRIVATE_JSON_LENGTH) throw new PrivateTxLinkError('too-large')
  try {
    return JSON.parse(text)
  } catch {
    throw new PrivateTxLinkError('malformed')
  }
}

const decodeFragment = async (fragment: string): Promise<unknown> => {
  if (fragment.length > MAX_PRIVATE_LINK_LENGTH) throw new PrivateTxLinkError('too-large')

  const dotIndex = fragment.indexOf('.')
  if (dotIndex === -1 || fragment.slice(0, dotIndex) !== LINK_VERSION) {
    throw new PrivateTxLinkError('unsupported-version')
  }

  try {
    return await decodeGzipBase64Url(fragment.slice(dotIndex + 1), MAX_PRIVATE_LINK_LENGTH)
  } catch (error) {
    throw new PrivateTxLinkError(error instanceof FragmentCodecError ? error.reason : 'malformed')
  }
}

export const decodePrivateTxLink = async (input: string): Promise<PrivateTxLinkPayload> => {
  const text = input.trim()
  const parsed = text.startsWith('{') ? parseJsonText(text) : await decodeFragment(extractFragment(text))

  if (!isRecord(parsed)) throw new PrivateTxLinkError('malformed')
  if (!isPayload(parsed)) throw new PrivateTxLinkError('invalid-fields')

  return sanitize(parsed)
}
