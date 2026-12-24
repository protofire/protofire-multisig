import { act, fireEvent, render, screen } from '@/tests/test-utils'
import { faker } from '@faker-js/faker'
import { AppRoutes } from '@/config/routes'
import { HINT_SNOOZE_MS } from '../../constants'
import { useHintScope } from '../../hooks/useHintScope'
import { useHintsDebugMode } from '../../hooks/useHintsDebugMode'
import {
  getHintsState,
  getSessionInlineCount,
  getSessionShownHintIds,
  resetHintsStorage,
  selectHintState,
  selectLastInlineShownAt,
  type HintScope,
} from '../../services/hintStorage'
import { HintPlacement, type Hint } from '../../types'
import InlineHint from '.'

jest.mock('../../hooks/useHintScope', () => ({ useHintScope: jest.fn() }))
jest.mock('../../hooks/useHintsDebugMode', () => ({ useHintsDebugMode: jest.fn() }))

const NOW = 1_700_000_000_000
const SAFE_PARAM = 'eth:0x0000000000000000000000000000000000000001'

const hint: Hint = {
  id: 'proposers',
  surface: 'inline',
  placement: HintPlacement.QUEUE_TX_AWAITING_SIGNATURES,
  priority: 1,
  isEligible: () => true,
  isSuppressed: () => false,
  title: 'Hint title',
  body: 'Hint body',
  cta: { label: 'Do it', href: AppRoutes.settings.setup },
}

const renderHint = (props: Partial<Hint> = {}) =>
  render(<InlineHint hint={{ ...hint, ...props }} />, { routerProps: { query: { safe: SAFE_PARAM } } })

const getStoredState = (scope: HintScope) => selectHintState(getHintsState(), scope, hint.id, NOW)

describe('InlineHint', () => {
  let scope: HintScope

  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Date, 'now').mockReturnValue(NOW)
    act(() => resetHintsStorage())
    ;(useHintsDebugMode as jest.Mock).mockReturnValue([false, jest.fn()])
    scope = {
      chainId: '1',
      safeAddress: faker.finance.ethereumAddress(),
      signerAddress: faker.finance.ethereumAddress(),
    }
    ;(useHintScope as jest.Mock).mockReturnValue(scope)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('renders the title, body, CTA and both close buttons', () => {
    renderHint()

    expect(screen.getByText('Hint title')).toBeInTheDocument()
    expect(screen.getByText('Hint body')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Do it' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remind me later' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: "Don't show again" })).toBeInTheDocument()
  })

  it('renders no CTA when the hint has none', () => {
    renderHint({ cta: undefined })

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Remind me later' })).toBeInTheDocument()
  })

  it('links the CTA to its route and keeps the current Safe', () => {
    renderHint()

    const href = screen.getByRole('link', { name: 'Do it' }).getAttribute('href')
    expect(href).toBe(`${AppRoutes.settings.setup}?safe=${encodeURIComponent(SAFE_PARAM)}`)
  })

  it('records the hint as shown once, even after re-renders', () => {
    const { rerender } = renderHint()
    rerender(<InlineHint hint={hint} />)

    expect(getSessionShownHintIds()).toEqual([hint.id])
    expect(getSessionInlineCount()).toBe(1)
    expect(selectLastInlineShownAt(getHintsState())).toBe(NOW)
  })

  it('records nothing for the fatigue rules in the debug mode', () => {
    ;(useHintsDebugMode as jest.Mock).mockReturnValue([true, jest.fn()])

    renderHint()

    expect(screen.getByTestId('inline-hint')).toBeInTheDocument()
    expect(getSessionShownHintIds()).toEqual([])
    expect(getSessionInlineCount()).toBe(0)
    expect(selectLastInlineShownAt(getHintsState())).toBeUndefined()
  })

  it('still stores the user choice in the debug mode', () => {
    ;(useHintsDebugMode as jest.Mock).mockReturnValue([true, jest.fn()])

    renderHint()
    fireEvent.click(screen.getByRole('button', { name: "Don't show again" }))

    expect(getStoredState(scope)).toEqual({ status: 'dismissed' })
  })

  it('stores nothing before the user clicks', () => {
    renderHint()

    expect(getStoredState(scope)).toBeUndefined()
  })

  it('marks the hint as done when the CTA is clicked', () => {
    renderHint()

    fireEvent.click(screen.getByRole('link', { name: 'Do it' }))

    expect(getStoredState(scope)).toEqual({ status: 'done' })
  })

  it('dismisses the hint forever on "Don\'t show again"', () => {
    renderHint()

    fireEvent.click(screen.getByRole('button', { name: "Don't show again" }))

    expect(getStoredState(scope)).toEqual({ status: 'dismissed' })
  })

  it('snoozes the hint for the snooze duration on "Remind me later"', () => {
    renderHint()

    fireEvent.click(screen.getByRole('button', { name: 'Remind me later' }))

    expect(getStoredState(scope)).toEqual({ status: 'snoozed', until: NOW + HINT_SNOOZE_MS })
    expect(selectHintState(getHintsState(), scope, hint.id, NOW + HINT_SNOOZE_MS)).toBeUndefined()
  })

  it('stores the state only for the current signer, Safe and chain', () => {
    renderHint()

    fireEvent.click(screen.getByRole('button', { name: "Don't show again" }))

    expect(getStoredState({ ...scope, signerAddress: faker.finance.ethereumAddress() })).toBeUndefined()
    expect(getStoredState({ ...scope, safeAddress: faker.finance.ethereumAddress() })).toBeUndefined()
    expect(getStoredState({ ...scope, chainId: '137' })).toBeUndefined()
  })
})
