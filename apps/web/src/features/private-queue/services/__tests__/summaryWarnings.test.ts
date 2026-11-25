import { getAddress } from 'ethers'
import { buildPrivateTxData } from '../../testing/signedPayload'
import type { DecodedCall, PrivateSafeTxData } from '../../types'
import { getSummaryWarnings, hasCustomGasParams, hasSummaryWarning, paysGasRefund } from '../summaryWarnings'

const MULTI_SEND_141 = getAddress('0x38869bf66a61cf6bdb996a6ae40d5853fd43b526')
const OTHER = getAddress('0x1111111111111111111111111111111111111111')

const transfer: DecodedCall = { kind: 'call', method: 'transfer', params: [], reencodeMatches: true }
const batch = (reencodeMatches = true, operation: 0 | 1 = 0): DecodedCall => ({
  kind: 'multisend',
  calls: [{ to: OTHER, value: '0', operation, decoded: transfer }],
  reencodeMatches,
})

const warningsOf = (tx: Partial<PrivateSafeTxData>, decoded: DecodedCall = transfer) =>
  getSummaryWarnings({ tx: buildPrivateTxData(tx), decoded, chainId: '1', safeVersion: '1.4.1' })

describe('summaryWarnings', () => {
  it('has no warning for a plain call with default gas parameters', () => {
    expect(warningsOf({})).toEqual([])
    expect(hasSummaryWarning({ tx: buildPrivateTxData(), decoded: transfer, chainId: '1', safeVersion: '1.4.1' })).toBe(
      false,
    )
  })

  it('warns about an untrusted delegate call but not about an official MultiSend batch', () => {
    expect(warningsOf({ operation: 1, to: OTHER })).toContain('untrusted-delegate-call')
    expect(warningsOf({ operation: 1, to: MULTI_SEND_141 }, batch())).toEqual([])
    expect(warningsOf({ operation: 1, to: MULTI_SEND_141 }, batch())).not.toContain('untrusted-delegate-call')
  })

  it('treats a delegate call as untrusted until the Safe version is known', () => {
    expect(
      getSummaryWarnings({
        tx: buildPrivateTxData({ operation: 1, to: MULTI_SEND_141 }),
        decoded: batch(),
        chainId: '1',
        safeVersion: undefined,
      }),
    ).toContain('untrusted-delegate-call')
  })

  it('warns about a re-encoding mismatch', () => {
    expect(warningsOf({}, { ...transfer, reencodeMatches: false })).toEqual(['reencode-mismatch'])
    expect(warningsOf({ operation: 1, to: MULTI_SEND_141 }, batch(false))).toContain('reencode-mismatch')
  })

  it('warns about a batch that does not go through an official MultiSend', () => {
    expect(warningsOf({ to: OTHER }, batch())).toEqual(['unofficial-batch'])
  })

  it.each([
    ['gasPrice', { gasPrice: '1' }, ['gas-refund', 'custom-gas-params']],
    ['gasToken', { gasToken: OTHER }, ['gas-refund', 'custom-gas-params']],
    ['refundReceiver', { refundReceiver: OTHER }, ['gas-refund', 'custom-gas-params']],
    ['safeTxGas', { safeTxGas: '1' }, ['custom-gas-params']],
    ['baseGas', { baseGas: '1' }, ['custom-gas-params']],
  ])('warns about a non-default %s', (_, tx, expected) => {
    expect(warningsOf(tx)).toEqual(expected)
  })

  it('exposes the gas predicates', () => {
    expect(paysGasRefund(buildPrivateTxData({ gasPrice: '1' }))).toBe(true)
    expect(paysGasRefund(buildPrivateTxData({ safeTxGas: '1' }))).toBe(false)
    expect(hasCustomGasParams(buildPrivateTxData({ safeTxGas: '1' }))).toBe(true)
    expect(hasCustomGasParams(buildPrivateTxData())).toBe(false)
  })
})
