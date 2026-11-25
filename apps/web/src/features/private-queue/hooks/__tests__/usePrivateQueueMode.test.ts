import { faker } from '@faker-js/faker'
import { renderHook } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import useSafeInfo from '@/hooks/useSafeInfo'
import type { RootState } from '@/store'
import { usePrivateQueueMode, usePrivateQueueModeFor } from '../usePrivateQueueMode'
import { usePrivateTxs } from '../usePrivateTxs'
import { privateSafeKey } from '../../utils/safeKey'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../testing/signedPayload'

jest.mock('@/hooks/useSafeInfo')

const safeAddress = faker.finance.ethereumAddress()
const chainId = '1'
const key = privateSafeKey(chainId, safeAddress)

const mockSafeInfo = (deployed: boolean) =>
  (useSafeInfo as jest.Mock).mockReturnValue({ safe: { deployed, chainId }, safeAddress })

const linksState = { privateQueue: { modes: { [key]: 'links' }, txs: {} } } as unknown as Partial<RootState>

describe('usePrivateQueueMode', () => {
  afterEach(() => jest.restoreAllMocks())

  it('returns off when the flag is disabled even if the slice says links', () => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(false)
    mockSafeInfo(true)
    const { result } = renderHook(() => usePrivateQueueMode(), { initialReduxState: linksState })
    expect(result.current).toBe('off')
  })

  it('returns links when the flag is on and the Safe is deployed', () => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(true)
    mockSafeInfo(true)
    const { result } = renderHook(() => usePrivateQueueMode(), { initialReduxState: linksState })
    expect(result.current).toBe('links')
  })

  it('returns off for an undeployed Safe', () => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(true)
    mockSafeInfo(false)
    const { result } = renderHook(() => usePrivateQueueMode(), { initialReduxState: linksState })
    expect(result.current).toBe('off')
  })

  it('usePrivateQueueModeFor reads flag and slice without safe info', () => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(true)
    ;(useSafeInfo as jest.Mock).mockImplementation(() => {
      throw new Error('must not be called')
    })
    const { result } = renderHook(() => usePrivateQueueModeFor(chainId, safeAddress), {
      initialReduxState: linksState,
    })
    expect(result.current).toBe('links')
  })

  it('usePrivateTxs returns records of the current Safe', () => {
    mockSafeInfo(true)
    const record = payloadToRecord(
      buildSignedPayload({ chainId, safe: safeAddress, safeVersion: '1.4.1', tx: buildPrivateTxData(), signers: [] }),
      1,
    )
    const { result } = renderHook(() => usePrivateTxs(), {
      initialReduxState: {
        privateQueue: { modes: {}, txs: { [key]: { [record.safeTxHash]: record } } },
      } as unknown as Partial<RootState>,
    })
    expect(result.current).toHaveLength(1)
  })
})
