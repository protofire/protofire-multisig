import { renderHook } from '@testing-library/react'
import { faker } from '@faker-js/faker'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { HintPlacement, type HintContext } from '../types'
import { useHint } from './useHint'
import { useHintContext } from './useHintContext'
import { useIsHintsEnabled } from './useIsHintsEnabled'
import { useHintsDebugMode } from './useHintsDebugMode'

jest.mock('./useIsHintsEnabled', () => ({ useIsHintsEnabled: jest.fn() }))
jest.mock('./useHintContext', () => ({ useHintContext: jest.fn() }))
jest.mock('./useHintsDebugMode', () => ({ useHintsDebugMode: jest.fn() }))

const NOW = 1_700_000_000_000

const mockContext = (overrides: Partial<HintContext> = {}) =>
  (useHintContext as jest.Mock).mockReturnValue({
    chainId: '1',
    enabledFeatures: [FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS],
    threshold: 2,
    ownersCount: 3,
    proposersCount: 0,
    signerAddress: faker.finance.ethereumAddress(),
    txCreatedAt: [NOW - 60_000, NOW],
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

const run = (placement: HintPlacement) => renderHook(() => useHint(placement)).result.current

describe('useHint', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(true)
    ;(useHintsDebugMode as jest.Mock).mockReturnValue([false, jest.fn()])
    mockContext()
  })

  it.each([
    [HintPlacement.QUEUE_TX_AWAITING_SIGNATURES, 'proposers'],
    [HintPlacement.QUEUE, 'batching'],
    [HintPlacement.SAFE_CREATION_LOADING, 'creation-tip'],
  ])('returns the best hint for %s', (placement, expectedId) => {
    expect(run(placement)?.id).toBe(expectedId)
  })

  it.each([false, undefined])('returns nothing when FEATURE_HINTS is %s', (enabled) => {
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(enabled)

    Object.values(HintPlacement).forEach((placement) => expect(run(placement)).toBeUndefined())
  })

  it('hides a hint whose chain flag is off', () => {
    mockContext({ enabledFeatures: [FEATURES.FEATURE_HINTS] })

    expect(run(HintPlacement.QUEUE_TX_AWAITING_SIGNATURES)).toBeUndefined()
  })

  it('hides a suppressed hint', () => {
    mockContext({ proposersCount: 1 })

    expect(run(HintPlacement.QUEUE_TX_AWAITING_SIGNATURES)).toBeUndefined()
  })

  it('hides an ineligible hint', () => {
    mockContext({ txCreatedAt: [] })

    expect(run(HintPlacement.QUEUE)).toBeUndefined()
  })

  it('applies the fatigue rules', () => {
    mockContext({ hintStates: { proposers: { status: 'dismissed' } } })
    expect(run(HintPlacement.QUEUE_TX_AWAITING_SIGNATURES)).toBeUndefined()

    mockContext({ visitCount: 1 })
    expect(run(HintPlacement.QUEUE)).toBeUndefined()
  })

  it('exempts loading tips from the inline session limit and cooldown', () => {
    mockContext({ sessionInlineCount: 2, lastInlineShownAt: NOW, visitCount: undefined })

    expect(run(HintPlacement.QUEUE)).toBeUndefined()
    expect(run(HintPlacement.SAFE_CREATION_LOADING)?.id).toBe('creation-tip')
  })

  describe('context overrides', () => {
    it('merges the overrides into the context', () => {
      const overrides = { executedTx: { kind: 'transfer-out', recipientKnown: false } } as const

      expect(run(HintPlacement.TX_EXECUTION_LOADING)?.id).toBe('exec-proposers')
      expect(renderHook(() => useHint(HintPlacement.TX_EXECUTION_LOADING, overrides)).result.current?.id).toBe(
        'exec-address-book',
      )
    })

    it('keeps the context fields that are not overridden', () => {
      mockContext({ proposersCount: 1 })

      const { result } = renderHook(() => useHint(HintPlacement.TX_EXECUTION_LOADING, { executedTx: undefined }))

      expect(result.current?.id).toBe('exec-batching')
    })
  })

  describe('debug mode', () => {
    beforeEach(() => {
      ;(useHintsDebugMode as jest.Mock).mockReturnValue([true, jest.fn()])
    })

    it('skips the frequency rules', () => {
      mockContext({
        visitCount: 1,
        sessionInlineCount: 2,
        lastInlineShownAt: NOW,
        loadingTipShows: { 'creation-tip': 100 },
      })

      expect(run(HintPlacement.QUEUE_TX_AWAITING_SIGNATURES)?.id).toBe('proposers')
      expect(run(HintPlacement.QUEUE)?.id).toBe('batching')
      expect(run(HintPlacement.SAFE_CREATION_LOADING)?.id).toBe('creation-tip')
    })

    it.each([
      ['dismissed', { status: 'dismissed' }],
      ['done', { status: 'done' }],
      ['snoozed', { status: 'snoozed', until: NOW + 1 }],
    ] as const)('respects a %s hint', (_, state) => {
      mockContext({ hintStates: { proposers: state, 'creation-tip': state } })

      expect(run(HintPlacement.QUEUE_TX_AWAITING_SIGNATURES)).toBeUndefined()
      expect(run(HintPlacement.SAFE_CREATION_LOADING)).toBeUndefined()
    })

    it('still applies flags, eligibility and suppression', () => {
      mockContext({ proposersCount: 1, txCreatedAt: [] })

      expect(run(HintPlacement.QUEUE_TX_AWAITING_SIGNATURES)).toBeUndefined()
      expect(run(HintPlacement.QUEUE)).toBeUndefined()
    })

    it('does not show hints when FEATURE_HINTS is off', () => {
      ;(useIsHintsEnabled as jest.Mock).mockReturnValue(false)

      expect(run(HintPlacement.QUEUE)).toBeUndefined()
    })
  })
})
