import type { ReactNode } from 'react'
import { act, render, screen } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import { chainBuilder } from '@/tests/builders/chains'
import { _resetFeatureRegistry } from '@/features/__core__/useLoadFeature'
import { SimpleSwapFeature } from '@/features/simpleswap'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { SIMPLESWAP_DISCLAIMER_NOTE } from '@/features/simpleswap/constants'
import { Bridge } from '.'

type PassThroughProps = { children: ReactNode }
const mockPassThrough = ({ children }: PassThroughProps) => <>{children}</>

jest.mock('@/components/wrappers/FeatureWrapper', () => ({
  FeatureWrapper: (props: PassThroughProps) => mockPassThrough(props),
}))
jest.mock('@/components/wrappers/SanctionWrapper', () => ({
  SanctionWrapper: (props: PassThroughProps) => mockPassThrough(props),
}))
jest.mock('@/components/wrappers/DisclaimerWrapper', () => ({
  DisclaimerWrapper: ({ children, extraNote }: PassThroughProps & { extraNote?: ReactNode }) => (
    <>
      <div data-testid="disclaimer-note">{extraNote}</div>
      {children}
    </>
  ),
}))
jest.mock('../BridgeWidget', () => ({
  BridgeWidget: () => <div data-testid="bridge-widget" />,
}))

const TRON_MAINNET_ID = '728126428'

const mockChain = (chainId: string, features: FEATURES[]) => {
  jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chainBuilder().with({ chainId, features }).build())
}

// The swap flag alone still loads the shared feature chunk; let it settle before asserting
const settleFeatureLoad = async () => {
  await act(async () => {
    await SimpleSwapFeature.load()
    await Promise.resolve()
  })
}

describe('Bridge provider selection', () => {
  beforeEach(() => {
    _resetFeatureRegistry()
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders only the LI.FI bridge widget when SimpleSwap bridge is off', async () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.BRIDGE, FEATURES.SIMPLESWAP_SWAP])

    render(<Bridge />)
    await settleFeatureLoad()

    expect(screen.getByTestId('bridge-widget')).toBeInTheDocument()
    expect(screen.queryByTestId('provider-switch-simpleswap')).not.toBeInTheDocument()
    expect(screen.queryByTestId('swap-providers-loading')).not.toBeInTheDocument()
    expect(screen.getByTestId('disclaimer-note')).toBeEmptyDOMElement()
  })

  it('renders only the LI.FI bridge widget on non-Tron chains', () => {
    mockChain('1', [FEATURES.BRIDGE, FEATURES.SIMPLESWAP_BRIDGE])

    render(<Bridge />)

    expect(screen.getByTestId('bridge-widget')).toBeInTheDocument()
    expect(screen.queryByTestId('provider-switch-simpleswap')).not.toBeInTheDocument()
    expect(screen.getByTestId('disclaimer-note')).toBeEmptyDOMElement()
  })

  it('renders the provider switch on Tron with SimpleSwap bridge on', async () => {
    mockChain(TRON_MAINNET_ID, [FEATURES.BRIDGE, FEATURES.SIMPLESWAP_BRIDGE])

    render(<Bridge />)

    expect(await screen.findByTestId('provider-switch-simpleswap')).toBeInTheDocument()
    expect(screen.getByTestId('provider-switch-lifi')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('bridge-widget')).toBeVisible()
    expect(screen.getByTestId('disclaimer-note')).toHaveTextContent(SIMPLESWAP_DISCLAIMER_NOTE)
  })
})
