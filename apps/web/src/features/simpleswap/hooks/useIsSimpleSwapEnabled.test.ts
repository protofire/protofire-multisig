import { renderHook } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import { chainBuilder } from '@/tests/builders/chains'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { useIsSimpleSwapEnabled } from './useIsSimpleSwapEnabled'

const TRON_MAINNET_ID = '728126428'
const ETHEREUM_ID = '1'

const mockChain = (chainId: string, features: FEATURES[]) => {
  jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chainBuilder().with({ chainId, features }).build())
}

describe('useIsSimpleSwapEnabled', () => {
  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('returns true on Tron mainnet when the mode flag is on', () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.SIMPLESWAP_SWAP, FEATURES.SIMPLESWAP_BRIDGE])

    expect(renderHook(() => useIsSimpleSwapEnabled('swap')).result.current).toBe(true)
    expect(renderHook(() => useIsSimpleSwapEnabled('bridge')).result.current).toBe(true)
  })

  it('returns false on a non-Tron chain even when the flags are on', () => {
    mockChain(ETHEREUM_ID, [FEATURES.SIMPLESWAP_SWAP, FEATURES.SIMPLESWAP_BRIDGE])

    expect(renderHook(() => useIsSimpleSwapEnabled('swap')).result.current).toBe(false)
    expect(renderHook(() => useIsSimpleSwapEnabled('bridge')).result.current).toBe(false)
  })

  it('returns false on Tron when the flags are off', () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.BRIDGE])

    expect(renderHook(() => useIsSimpleSwapEnabled('swap')).result.current).toBe(false)
    expect(renderHook(() => useIsSimpleSwapEnabled('bridge')).result.current).toBe(false)
  })

  it('only enables swap when only the swap flag is on', () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.SIMPLESWAP_SWAP])

    expect(renderHook(() => useIsSimpleSwapEnabled('swap')).result.current).toBe(true)
    expect(renderHook(() => useIsSimpleSwapEnabled('bridge')).result.current).toBe(false)
  })

  it('only enables bridge when only the bridge flag is on', () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.SIMPLESWAP_BRIDGE])

    expect(renderHook(() => useIsSimpleSwapEnabled('swap')).result.current).toBe(false)
    expect(renderHook(() => useIsSimpleSwapEnabled('bridge')).result.current).toBe(true)
  })

  it('returns false while the chain is not loaded', () => {
    jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(undefined)

    expect(renderHook(() => useIsSimpleSwapEnabled('swap')).result.current).toBe(false)
    expect(renderHook(() => useIsSimpleSwapEnabled('bridge')).result.current).toBe(false)
  })
})
