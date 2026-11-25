import type { PrivateTxRecord } from '../../types'
import { getPrivateTxStatus } from '../status'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

const buildRecord = (nonce: number, executionTxHash?: string): PrivateTxRecord => ({
  chainId: '1',
  safeAddress: '0x1111111111111111111111111111111111111111',
  safeVersion: '1.4.1',
  safeTxHash: `0x${'ab'.repeat(32)}`,
  tx: {
    to: ZERO_ADDRESS,
    value: '0',
    data: '0x',
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: ZERO_ADDRESS,
    refundReceiver: ZERO_ADDRESS,
    nonce,
  },
  signatures: {},
  createdAt: 0,
  executionTxHash,
})

describe('getPrivateTxStatus', () => {
  it.each([
    ['executed', buildRecord(5, '0xexec'), { threshold: 2, onChainNonce: 6, validSignerCount: 2 }],
    ['outdated', buildRecord(5), { threshold: 2, onChainNonce: 6, validSignerCount: 2 }],
    ['future-nonce', buildRecord(7), { threshold: 2, onChainNonce: 6, validSignerCount: 2 }],
    ['ready', buildRecord(6), { threshold: 2, onChainNonce: 6, validSignerCount: 2 }],
    ['ready', buildRecord(6), { threshold: 2, onChainNonce: 6, validSignerCount: 3 }],
    ['awaiting-signatures', buildRecord(6), { threshold: 2, onChainNonce: 6, validSignerCount: 1 }],
  ] as const)('returns %s', (expected, record, ctx) => {
    expect(getPrivateTxStatus(record, ctx)).toBe(expected)
  })

  it('is executed when the transaction is in the gateway history, whoever executed it', () => {
    expect(
      getPrivateTxStatus(buildRecord(5), { threshold: 2, onChainNonce: 6, validSignerCount: 0, isInHistory: true }),
    ).toBe('executed')
  })

  it('awaits signatures at the current nonce when signatures are below the threshold', () => {
    expect(getPrivateTxStatus(buildRecord(6), { threshold: 3, onChainNonce: 6, validSignerCount: 2 })).toBe(
      'awaiting-signatures',
    )
  })

  it('does not report an execution until the on-chain nonce has moved past it', () => {
    expect(getPrivateTxStatus(buildRecord(6, '0xexec'), { threshold: 1, onChainNonce: 6, validSignerCount: 1 })).toBe(
      'ready',
    )
  })

  it('reports a future nonce even when enough signatures are collected', () => {
    expect(getPrivateTxStatus(buildRecord(9), { threshold: 1, onChainNonce: 6, validSignerCount: 3 })).toBe(
      'future-nonce',
    )
  })
})
