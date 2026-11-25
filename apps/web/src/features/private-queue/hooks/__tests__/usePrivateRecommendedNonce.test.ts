import { faker } from '@faker-js/faker'
import { renderHook } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import useSafeInfo from '@/hooks/useSafeInfo'
import type { RootState } from '@/store'
import { usePrivateRecommendedNonce } from '../usePrivateRecommendedNonce'
import { privateSafeKey } from '../../utils/safeKey'
import type { PrivateQueueMode, PrivateTxRecord } from '../../types'

jest.mock('@/hooks/useSafeInfo')

const safeAddress = faker.finance.ethereumAddress()
const chainId = '1'
const key = privateSafeKey(chainId, safeAddress)

const buildRecord = (nonce: number, executionTxHash?: string): PrivateTxRecord => {
  const safeTxHash = faker.string.hexadecimal({ length: 64, casing: 'lower' })
  return {
    chainId,
    safeAddress,
    safeVersion: '1.4.1',
    safeTxHash,
    tx: {
      to: faker.finance.ethereumAddress(),
      value: '0',
      data: '0x',
      operation: 0,
      safeTxGas: '0',
      baseGas: '0',
      gasPrice: '0',
      gasToken: '0x0000000000000000000000000000000000000000',
      refundReceiver: '0x0000000000000000000000000000000000000000',
      nonce,
    },
    signatures: {},
    createdAt: nonce,
    executionTxHash,
  }
}

const buildState = (mode: PrivateQueueMode, records: PrivateTxRecord[]) =>
  ({
    privateQueue: {
      modes: { [key]: mode },
      txs: { [key]: Object.fromEntries(records.map((record) => [record.safeTxHash, record])) },
    },
  }) as unknown as Partial<RootState>

const render = (safeNonce: number, state: Partial<RootState>) => {
  ;(useSafeInfo as jest.Mock).mockReturnValue({ safe: { deployed: true, chainId, nonce: safeNonce }, safeAddress })
  return renderHook(() => usePrivateRecommendedNonce(), { initialReduxState: state })
}

describe('usePrivateRecommendedNonce', () => {
  beforeEach(() => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(true)
  })

  afterEach(() => jest.restoreAllMocks())

  it('returns undefined when the Safe is not in links mode', () => {
    const { result } = render(5, buildState('off', [buildRecord(5)]))
    expect(result.current).toBeUndefined()
  })

  it('returns the Safe nonce when there are no pending private txs', () => {
    const { result } = render(5, buildState('links', []))
    expect(result.current).toBe(5)
  })

  it('returns the next nonce after the highest pending private tx', () => {
    const { result } = render(5, buildState('links', [buildRecord(5), buildRecord(6)]))
    expect(result.current).toBe(7)
  })

  it('ignores executed and outdated private txs', () => {
    const { result } = render(5, buildState('links', [buildRecord(3), buildRecord(6, '0xexecuted')]))
    expect(result.current).toBe(5)
  })
})
