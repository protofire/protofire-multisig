import { useEffect } from 'react'
import { act, render, screen, waitFor } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import { chainBuilder } from '@/tests/builders/chains'
import { _resetFeatureRegistry } from '@/features/__core__/useLoadFeature'
import { SimpleSwapFeature } from '@/features/simpleswap'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { SIMPLESWAP_DISCLAIMER_NOTE } from '@/features/simpleswap/constants'
import LifiSwapWidget from '.'

const mockLifiMount = jest.fn()

const mockIsConsentAccepted = jest.fn(() => true)

jest.mock('./useSwapConsent', () => ({
  __esModule: true,
  default: () => ({ isConsentAccepted: mockIsConsentAccepted(), onAccept: jest.fn() }),
}))

jest.mock('./components/LifiWidgetFrame', () => ({
  LifiWidgetFrame: function MockLifiWidgetFrame() {
    useEffect(() => {
      mockLifiMount()
    }, [])
    return <div data-testid="lifi-widget" />
  },
}))

const TRON_MAINNET_ID = '728126428'

const mockChain = (chainId: string, features: FEATURES[]) => {
  jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chainBuilder().with({ chainId, features }).build())
}

// The bridge flag alone still loads the shared feature chunk; let it settle before asserting
const settleFeatureLoad = async () => {
  await act(async () => {
    await SimpleSwapFeature.load()
    await Promise.resolve()
  })
}

describe('LifiSwapWidget provider selection', () => {
  beforeEach(() => {
    _resetFeatureRegistry()
    mockLifiMount.mockClear()
    mockIsConsentAccepted.mockReturnValue(true)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders only LI.FI when SimpleSwap swap is disabled', async () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.SIMPLESWAP_BRIDGE])

    render(<LifiSwapWidget />)
    await settleFeatureLoad()

    expect(screen.getByTestId('lifi-widget')).toBeInTheDocument()
    expect(screen.queryByTestId('provider-switch-simpleswap')).not.toBeInTheDocument()
    expect(screen.queryByTestId('swap-providers-loading')).not.toBeInTheDocument()
  })

  it('renders only LI.FI on non-Tron chains even when the flag is on', () => {
    mockChain('1', [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.SIMPLESWAP_SWAP])

    render(<LifiSwapWidget />)

    expect(screen.getByTestId('lifi-widget')).toBeInTheDocument()
    expect(screen.queryByTestId('provider-switch-simpleswap')).not.toBeInTheDocument()
  })

  it('shows a placeholder while loading and mounts LI.FI exactly once on Tron when enabled', async () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.SIMPLESWAP_SWAP])

    render(<LifiSwapWidget />)

    expect(screen.getByTestId('swap-providers-loading')).toBeInTheDocument()
    expect(screen.queryByTestId('lifi-widget')).not.toBeInTheDocument()

    expect(await screen.findByTestId('provider-switch-simpleswap')).toBeInTheDocument()
    expect(screen.getByTestId('provider-switch-lifi')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('lifi-widget')).toBeVisible()
    expect(mockLifiMount).toHaveBeenCalledTimes(1)
  })

  it('falls back to LI.FI only when the SimpleSwap feature fails to load', async () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.SIMPLESWAP_SWAP])
    jest.spyOn(SimpleSwapFeature, 'load').mockRejectedValue(new Error('chunk failed'))

    render(<LifiSwapWidget />)

    expect(await screen.findByTestId('lifi-widget')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByTestId('swap-providers-loading')).not.toBeInTheDocument())
    expect(screen.queryByTestId('provider-switch-simpleswap')).not.toBeInTheDocument()
    expect(mockLifiMount).toHaveBeenCalledTimes(1)
  })

  describe('consent disclaimer', () => {
    beforeEach(() => {
      mockIsConsentAccepted.mockReturnValue(false)
    })

    it('mentions SimpleSwap on Tron when SimpleSwap swap is on', async () => {
      mockChain(TRON_MAINNET_ID, [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.SIMPLESWAP_SWAP])

      render(<LifiSwapWidget />)
      await settleFeatureLoad()

      expect(screen.getByText(SIMPLESWAP_DISCLAIMER_NOTE)).toBeInTheDocument()
      expect(screen.queryByTestId('lifi-widget')).not.toBeInTheDocument()
    })

    it('does not mention SimpleSwap when SimpleSwap swap is off', async () => {
      mockChain(TRON_MAINNET_ID, [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.SIMPLESWAP_BRIDGE])

      render(<LifiSwapWidget />)
      await settleFeatureLoad()

      expect(screen.getByText('You are now accessing a third party widget.')).toBeInTheDocument()
      expect(screen.queryByText(SIMPLESWAP_DISCLAIMER_NOTE)).not.toBeInTheDocument()
    })

    it('does not mention SimpleSwap on non-Tron chains', () => {
      mockChain('1', [FEATURES.NATIVE_SWAPS_LIFI, FEATURES.SIMPLESWAP_SWAP])

      render(<LifiSwapWidget />)

      expect(screen.getByText('You are now accessing a third party widget.')).toBeInTheDocument()
      expect(screen.queryByText(SIMPLESWAP_DISCLAIMER_NOTE)).not.toBeInTheDocument()
    })
  })
})
