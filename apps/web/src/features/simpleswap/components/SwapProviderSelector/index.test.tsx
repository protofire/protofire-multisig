import { act, fireEvent, render, screen } from '@/tests/test-utils'
import { SIMPLESWAP_BRIDGE_WIDGET_ID, SIMPLESWAP_SWAP_WIDGET_ID } from '@/config/constants.extra'
import {
  SIMPLESWAP_EXPIRY_WARNING,
  SIMPLESWAP_IFRAME_SANDBOX,
  SIMPLESWAP_LOAD_TIMEOUT_MS,
  SIMPLESWAP_UNAVAILABLE_MESSAGE,
} from '../../constants'
import SwapProviderSelector from '.'

const LIFI_TEST_ID = 'lifi-widget'
const lifi = <div data-testid={LIFI_TEST_ID} />

const getFrame = () => screen.getByTitle('SimpleSwap widget')

const selectSimpleSwap = () => {
  fireEvent.click(screen.getByTestId('provider-switch-simpleswap'))
}

describe('SwapProviderSelector', () => {
  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows LI.FI by default with the provider switch', () => {
    render(<SwapProviderSelector mode="swap" lifi={lifi} />)

    expect(screen.getByTestId(LIFI_TEST_ID)).toBeVisible()
    expect(screen.getByTestId('provider-switch-lifi')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('provider-switch-simpleswap')).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByTestId('provider-switch-lifi')).toHaveTextContent('Safe transaction')
    expect(screen.getByTestId('provider-switch-simpleswap')).toHaveTextContent('Manual transfer')
    expect(screen.queryByTitle('SimpleSwap widget')).not.toBeInTheDocument()
  })

  it('shows the SimpleSwap swap widget when SimpleSwap is selected', () => {
    render(<SwapProviderSelector mode="swap" lifi={lifi} />)

    selectSimpleSwap()

    const frame = getFrame()
    expect(frame).toHaveAttribute('src', `https://simpleswap.io/widget/${SIMPLESWAP_SWAP_WIDGET_ID}`)
    expect(frame).toHaveAttribute('id', 'simpleswap-frame-swap')
    expect(frame).toHaveAttribute('sandbox', SIMPLESWAP_IFRAME_SANDBOX)
    expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer')
    expect(frame).toHaveAttribute('allow', 'clipboard-write')
    expect(screen.getByTestId(LIFI_TEST_ID)).not.toBeVisible()
    expect(screen.getByText('Enter your Safe address as the recipient')).toBeInTheDocument()
    expect(screen.getByText(SIMPLESWAP_EXPIRY_WARNING)).toBeInTheDocument()
    expect(screen.getByTestId('simpleswap-create-transfer')).toBeInTheDocument()
  })

  it('uses the bridge widget and recipient copy in bridge mode', () => {
    render(<SwapProviderSelector mode="bridge" lifi={lifi} />)

    selectSimpleSwap()

    expect(getFrame()).toHaveAttribute('src', `https://simpleswap.io/widget/${SIMPLESWAP_BRIDGE_WIDGET_ID}`)
    expect(getFrame()).toHaveAttribute('id', 'simpleswap-frame-bridge')
    expect(screen.getByText('Enter a recipient address you control on the destination network')).toBeInTheDocument()
    expect(screen.queryByText('Enter your Safe address as the recipient')).not.toBeInTheDocument()
  })

  it('keeps the SimpleSwap iframe mounted when switching back and forth', () => {
    render(<SwapProviderSelector mode="swap" lifi={lifi} />)

    selectSimpleSwap()
    const frame = getFrame()
    fireEvent.load(frame)

    fireEvent.click(screen.getByTestId('provider-switch-lifi'))

    expect(screen.getByTestId(LIFI_TEST_ID)).toBeVisible()
    expect(frame).toBeInTheDocument()
    expect(frame).not.toBeVisible()

    selectSimpleSwap()

    expect(getFrame()).toBe(frame)
    expect(frame).toBeVisible()
    expect(screen.getByTestId(LIFI_TEST_ID)).not.toBeVisible()
  })

  it('keeps SimpleSwap once the widget has loaded', () => {
    jest.useFakeTimers()
    render(<SwapProviderSelector mode="swap" lifi={lifi} />)

    selectSimpleSwap()
    fireEvent.load(getFrame())
    act(() => {
      jest.advanceTimersByTime(SIMPLESWAP_LOAD_TIMEOUT_MS + 1)
    })

    expect(getFrame()).toBeInTheDocument()
    expect(screen.queryByText(SIMPLESWAP_UNAVAILABLE_MESSAGE)).not.toBeInTheDocument()
  })

  it('falls back to LI.FI with a notice when the widget does not load in time', () => {
    jest.useFakeTimers()
    render(<SwapProviderSelector mode="swap" lifi={lifi} />)

    selectSimpleSwap()
    act(() => {
      jest.advanceTimersByTime(SIMPLESWAP_LOAD_TIMEOUT_MS + 1)
    })

    expect(screen.queryByTitle('SimpleSwap widget')).not.toBeInTheDocument()
    expect(screen.getByTestId(LIFI_TEST_ID)).toBeVisible()
    expect(screen.getByText(SIMPLESWAP_UNAVAILABLE_MESSAGE)).toBeInTheDocument()
    expect(screen.queryByTestId('provider-switch-simpleswap')).not.toBeInTheDocument()
  })
})
