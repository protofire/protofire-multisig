import { getAddress } from 'ethers'
import type { DecodedCall } from '../../types'
import { hasReencodeMismatch, isOfficialMultiSendBatch, isTrustedDelegateCall } from '../delegateCallTrust'

const MULTI_SEND_CALL_ONLY_130 = getAddress('0x40a2accbd92bca938b02010e17a5b8929b49130d')
const MULTI_SEND_141 = getAddress('0x38869bf66a61cf6bdb996a6ae40d5853fd43b526')
const OTHER = getAddress('0x1111111111111111111111111111111111111111')

const transfer: DecodedCall = { kind: 'call', method: 'transfer', params: [], reencodeMatches: true }

const multiSend = (operations: Array<0 | 1>, inner: DecodedCall = transfer, reencodeMatches = true): DecodedCall => ({
  kind: 'multisend',
  calls: operations.map((operation) => ({ to: OTHER, value: '0', operation, decoded: inner })),
  reencodeMatches,
})

describe('delegateCallTrust', () => {
  it('trusts an official MultiSend of the Safe version on the chain', () => {
    expect(
      isTrustedDelegateCall({
        tx: { to: MULTI_SEND_CALL_ONLY_130, operation: 1 },
        decoded: multiSend([0, 0]),
        chainId: '1',
        safeVersion: '1.3.0+L2',
      }),
    ).toBe(true)
  })

  it.each([
    ['a non-official target', { to: OTHER, operation: 1 as const }, multiSend([0]), '1.4.1'],
    ['another Safe version', { to: MULTI_SEND_141, operation: 1 as const }, multiSend([0]), '1.3.0'],
    ['an unknown Safe version', { to: MULTI_SEND_141, operation: 1 as const }, multiSend([0]), null],
    ['an inner delegate call', { to: MULTI_SEND_141, operation: 1 as const }, multiSend([0, 1]), '1.4.1'],
    [
      'an outer re-encoding mismatch',
      { to: MULTI_SEND_141, operation: 1 as const },
      multiSend([0], transfer, false),
      '1.4.1',
    ],
    [
      'an inner re-encoding mismatch',
      { to: MULTI_SEND_141, operation: 1 as const },
      multiSend([0], { ...transfer, reencodeMatches: false }),
      '1.4.1',
    ],
    ['a non-MultiSend call', { to: MULTI_SEND_141, operation: 1 as const }, transfer, '1.4.1'],
    [
      'a nested MultiSend with an inner delegate call',
      { to: MULTI_SEND_141, operation: 1 as const },
      multiSend([0], multiSend([0, 1])),
      '1.4.1',
    ],
  ])('does not trust %s', (_, tx, decoded, safeVersion) => {
    expect(isTrustedDelegateCall({ tx, decoded, chainId: '1', safeVersion })).toBe(false)
  })

  it('trusts a nested MultiSend without inner delegate calls', () => {
    expect(
      isTrustedDelegateCall({
        tx: { to: MULTI_SEND_141, operation: 1 },
        decoded: multiSend([0], multiSend([0, 0])),
        chainId: '1',
        safeVersion: '1.4.1',
      }),
    ).toBe(true)
  })

  it('detects nested re-encoding mismatches', () => {
    expect(hasReencodeMismatch(multiSend([0]))).toBe(false)
    expect(hasReencodeMismatch(multiSend([0], { ...transfer, reencodeMatches: false }))).toBe(true)
    expect(hasReencodeMismatch({ kind: 'native-transfer' })).toBe(false)
  })

  it('treats only a delegate call to an official MultiSend of the Safe version as a Safe batch', () => {
    const check = (to: string, operation: 0 | 1, safeVersion?: string) =>
      isOfficialMultiSendBatch({ tx: { to, operation }, chainId: '1', safeVersion })

    expect(check(MULTI_SEND_141, 1, '1.4.1')).toBe(true)
    expect(check(MULTI_SEND_141, 0, '1.4.1')).toBe(false)
    expect(check(OTHER, 1, '1.4.1')).toBe(false)
    expect(check(MULTI_SEND_141, 1)).toBe(false)
  })
})
