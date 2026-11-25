import type { DecodedCall, PrivateSafeTxData } from '../types'
import { hasReencodeMismatch, isOfficialMultiSendBatch, isTrustedDelegateCall } from './delegateCallTrust'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

export type SummaryWarning =
  | 'untrusted-delegate-call'
  | 'reencode-mismatch'
  | 'unofficial-batch'
  | 'gas-refund'
  | 'custom-gas-params'

type SummaryWarningInput = {
  tx: PrivateSafeTxData
  decoded: DecodedCall
  chainId: string
  safeVersion?: string | null
}

const isZeroAmount = (value: string): boolean => BigInt(value) === 0n
const isZeroAddress = (address: string): boolean => address.toLowerCase() === ZERO_ADDRESS

export const paysGasRefund = (tx: PrivateSafeTxData): boolean =>
  !isZeroAmount(tx.gasPrice) || !isZeroAddress(tx.gasToken) || !isZeroAddress(tx.refundReceiver)

export const hasCustomGasParams = (tx: PrivateSafeTxData): boolean =>
  paysGasRefund(tx) || !isZeroAmount(tx.safeTxGas) || !isZeroAmount(tx.baseGas)

const WARNING_CHECKS: Array<[SummaryWarning, (input: SummaryWarningInput) => boolean]> = [
  ['untrusted-delegate-call', (input) => input.tx.operation === 1 && !isTrustedDelegateCall(input)],
  ['reencode-mismatch', ({ decoded }) => hasReencodeMismatch(decoded)],
  ['unofficial-batch', (input) => input.decoded.kind === 'multisend' && !isOfficialMultiSendBatch(input)],
  ['gas-refund', ({ tx }) => paysGasRefund(tx)],
  ['custom-gas-params', ({ tx }) => hasCustomGasParams(tx)],
]

/** The warnings the transaction summary shows for a private transaction. */
export const getSummaryWarnings = (input: SummaryWarningInput): SummaryWarning[] =>
  WARNING_CHECKS.filter(([, check]) => check(input)).map(([warning]) => warning)

export const hasSummaryWarning = (input: SummaryWarningInput): boolean => getSummaryWarnings(input).length > 0
