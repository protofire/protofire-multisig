import { act, fireEvent, render, screen, within } from '@/tests/test-utils'
import { faker } from '@faker-js/faker'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { useHintContext } from '../../hooks/useHintContext'
import { useHintsDebugMode } from '../../hooks/useHintsDebugMode'
import {
  getHintsState,
  getSessionInlineCount,
  recordInlineHintShown,
  resetHintsStorage,
  selectHintState,
  setHintState,
  type HintScope,
} from '../../services/hintStorage'
import type { HintContext } from '../../types'
import HintsDebugPanel from '.'

jest.mock('../../hooks/useHintContext', () => ({ useHintContext: jest.fn() }))
jest.mock('../../hooks/useHintsDebugMode', () => ({ useHintsDebugMode: jest.fn() }))

const mockConstants = { IS_PRODUCTION: false }
jest.mock('@/config/constants', () => ({
  ...jest.requireActual('@/config/constants'),
  get IS_PRODUCTION() {
    return mockConstants.IS_PRODUCTION
  },
}))

const NOW = 1_700_000_000_000

const mockContext = (overrides: Partial<HintContext> = {}) =>
  (useHintContext as jest.Mock).mockReturnValue({
    chainId: '1',
    enabledFeatures: [FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS],
    threshold: 2,
    ownersCount: 3,
    proposersCount: 0,
    signerAddress: faker.finance.ethereumAddress(),
    txCreatedAt: [],
    addressBookCount: 1,
    isRecoveryLoaded: true,
    isRecoveryUnavailable: false,
    recoveryModulesCount: 0,
    hintStates: {},
    loadingTipShows: {},
    visitCount: 10,
    lastInlineShownAt: undefined,
    sessionInlineCount: 0,
    sessionShownHintIds: [],
    now: NOW,
    ...overrides,
  } satisfies HintContext)

const openPanel = () => {
  render(<HintsDebugPanel />)
  fireEvent.click(screen.getByRole('button', { name: 'Hints debug' }))
}

const cellsOf = (id: string) =>
  within(screen.getByTestId(`hints-debug-row-${id}`))
    .getAllByRole('cell')
    .map((cell) => cell.textContent)

describe('HintsDebugPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockConstants.IS_PRODUCTION = false
    ;(useHintsDebugMode as jest.Mock).mockReturnValue([true, jest.fn()])
    mockContext()
    act(() => resetHintsStorage())
  })

  it('renders nothing when the debug mode is off', () => {
    ;(useHintsDebugMode as jest.Mock).mockReturnValue([false, jest.fn()])

    const { container } = render(<HintsDebugPanel />)

    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing in production builds', () => {
    mockConstants.IS_PRODUCTION = true

    const { container } = render(<HintsDebugPanel />)

    expect(container).toBeEmptyDOMElement()
  })

  it('lists every hint with its rule results', () => {
    mockContext({ hintStates: { proposers: { status: 'dismissed' } } })

    openPanel()

    // Hint, placement, priority, flag, eligible, suppressed, fatigue OK, state, shown
    expect(cellsOf('proposers')).toEqual([
      'proposers (inline)',
      'queue-tx-awaiting-signatures',
      '20',
      'yes',
      'yes',
      'no',
      'no',
      'dismissed',
      'no',
    ])
    expect(cellsOf('batching')).toEqual(['batching (inline)', 'queue', '10', 'yes', 'no', 'no', 'yes', '—', 'no'])
    expect(screen.getByTestId('hints-debug-row-creation-tip')).toBeInTheDocument()
  })

  it('shows the hint context', () => {
    mockContext({ visitCount: 4, sessionInlineCount: 1 })

    openPanel()

    const summary = screen.getByTestId('hints-debug-context')
    expect(summary).toHaveTextContent('threshold 2 of 3')
    expect(summary).toHaveTextContent('Safe visits 4')
    expect(summary).toHaveTextContent('inline hints this session 1')
  })

  it('resets the stored hint state', () => {
    const scope: HintScope = { chainId: '1', safeAddress: faker.finance.ethereumAddress(), signerAddress: undefined }
    act(() => {
      setHintState(scope, 'proposers', { status: 'dismissed' })
      recordInlineHintShown('batching')
    })

    openPanel()
    fireEvent.click(screen.getByRole('button', { name: 'Reset hint state' }))

    expect(selectHintState(getHintsState(), scope, 'proposers', NOW)).toBeUndefined()
    expect(getSessionInlineCount()).toBe(0)
  })
})
