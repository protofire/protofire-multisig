import { faker } from '@faker-js/faker'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { HINTS } from '../catalog'
import { MAX_LOADING_TIP_SHOWS } from '../constants'
import { HintPlacement, type Hint, type HintContext } from '../types'
import { isFlagEnabled, selectHint } from './selectHint'

const NOW = 1_700_000_000_000

const buildContext = (overrides: Partial<HintContext> = {}): HintContext => ({
  chainId: faker.string.numeric(3),
  enabledFeatures: [FEATURES.FEATURE_HINTS],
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
})

const buildHint = (overrides: Partial<Hint> = {}): Hint => ({
  id: 'proposers',
  surface: 'inline',
  placement: HintPlacement.QUEUE,
  priority: 10,
  isEligible: () => true,
  isSuppressed: () => false,
  title: faker.lorem.words(3),
  body: faker.lorem.sentence(),
  ...overrides,
})

describe('selectHint', () => {
  it('returns undefined when no hint matches the placement', () => {
    const hints = [buildHint({ placement: HintPlacement.QUEUE })]

    expect(selectHint(hints, HintPlacement.SAFE_CREATION_LOADING, buildContext())).toBeUndefined()
  })

  it('returns undefined for an empty catalog', () => {
    expect(selectHint([], HintPlacement.QUEUE, buildContext())).toBeUndefined()
  })

  describe('priority', () => {
    it('picks the highest-priority eligible hint', () => {
      const low = buildHint({ id: 'batching', priority: 10 })
      const high = buildHint({ id: 'proposers', priority: 20 })

      expect(selectHint([low, high], HintPlacement.QUEUE, buildContext())).toBe(high)
      expect(selectHint([high, low], HintPlacement.QUEUE, buildContext())).toBe(high)
    })

    it('falls back to a lower-priority hint when the higher one is not eligible', () => {
      const low = buildHint({ id: 'batching', priority: 10 })
      const high = buildHint({ id: 'proposers', priority: 20, isEligible: () => false })

      expect(selectHint([high, low], HintPlacement.QUEUE, buildContext())).toBe(low)
    })

    it('keeps catalog order on equal priority', () => {
      const first = buildHint({ id: 'batching' })
      const second = buildHint({ id: 'proposers' })

      expect(selectHint([first, second], HintPlacement.QUEUE, buildContext())).toBe(first)
    })

    it('ignores higher-priority hints of other placements', () => {
      const queueHint = buildHint({ id: 'batching', priority: 1 })
      const otherHint = buildHint({
        id: 'proposers',
        priority: 99,
        placement: HintPlacement.QUEUE_TX_AWAITING_SIGNATURES,
      })

      expect(selectHint([otherHint, queueHint], HintPlacement.QUEUE, buildContext())).toBe(queueHint)
    })
  })

  describe('feature flag gating', () => {
    const flagged = buildHint({ featureFlag: FEATURES.PROPOSERS })

    it('hides a hint whose chain flag is disabled', () => {
      expect(selectHint([flagged], HintPlacement.QUEUE, buildContext())).toBeUndefined()
    })

    it('shows a hint whose chain flag is enabled', () => {
      const ctx = buildContext({ enabledFeatures: [FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS] })

      expect(selectHint([flagged], HintPlacement.QUEUE, ctx)).toBe(flagged)
    })

    it('shows a hint without a chain flag regardless of enabled features', () => {
      const unflagged = buildHint()

      expect(selectHint([unflagged], HintPlacement.QUEUE, buildContext({ enabledFeatures: [] }))).toBe(unflagged)
    })

    it('falls back to a lower-priority hint when the higher one is flag-gated', () => {
      const unflagged = buildHint({ id: 'batching', priority: 1 })
      const gated = buildHint({ priority: 99, featureFlag: FEATURES.PROPOSERS })

      expect(selectHint([gated, unflagged], HintPlacement.QUEUE, buildContext())).toBe(unflagged)
    })

    it('isFlagEnabled checks the hint flag against the context', () => {
      expect(isFlagEnabled(flagged, buildContext())).toBe(false)
      expect(isFlagEnabled(flagged, buildContext({ enabledFeatures: [FEATURES.PROPOSERS] }))).toBe(true)
    })
  })

  describe('eligibility and suppression', () => {
    it('hides an ineligible hint', () => {
      expect(selectHint([buildHint({ isEligible: () => false })], HintPlacement.QUEUE, buildContext())).toBeUndefined()
    })

    it('hides a suppressed hint even when eligible', () => {
      expect(selectHint([buildHint({ isSuppressed: () => true })], HintPlacement.QUEUE, buildContext())).toBeUndefined()
    })

    it('falls back to a lower-priority hint when the higher one is suppressed', () => {
      const low = buildHint({ id: 'batching', priority: 10 })
      const high = buildHint({ id: 'proposers', priority: 20, isSuppressed: () => true })

      expect(selectHint([high, low], HintPlacement.QUEUE, buildContext())).toBe(low)
    })

    it('passes the context to the hint rules', () => {
      const isEligible = jest.fn(() => true)
      const isSuppressed = jest.fn(() => false)
      const ctx = buildContext()

      selectHint([buildHint({ isEligible, isSuppressed })], HintPlacement.QUEUE, ctx)

      expect(isEligible).toHaveBeenCalledWith(ctx)
      expect(isSuppressed).toHaveBeenCalledWith(ctx)
    })
  })

  describe('fatigue check', () => {
    it('lets a hint through when no fatigue rule applies', () => {
      const hint = buildHint()

      expect(selectHint([hint], HintPlacement.QUEUE, buildContext())).toBe(hint)
    })

    it('applies the real fatigue rules by default', () => {
      const hint = buildHint()

      expect(selectHint([hint], HintPlacement.QUEUE, buildContext({ visitCount: 1 }))).toBeUndefined()
      expect(
        selectHint([hint], HintPlacement.QUEUE, buildContext({ hintStates: { proposers: { status: 'dismissed' } } })),
      ).toBeUndefined()
    })

    it('falls back to a lower-priority hint when the higher one was dismissed', () => {
      const low = buildHint({ id: 'batching', priority: 10 })
      const high = buildHint({ id: 'proposers', priority: 20 })
      const ctx = buildContext({ hintStates: { proposers: { status: 'dismissed' } } })

      expect(selectHint([high, low], HintPlacement.QUEUE, ctx)).toBe(low)
    })

    it('hides hints rejected by the fatigue check', () => {
      const low = buildHint({ id: 'batching', priority: 10 })
      const high = buildHint({ id: 'proposers', priority: 20 })
      const passesFatigue = (hint: Hint) => hint.id !== 'proposers'

      expect(selectHint([high, low], HintPlacement.QUEUE, buildContext(), passesFatigue)).toBe(low)
    })
  })

  describe('with the real catalog', () => {
    const withProposersFlag = { enabledFeatures: [FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS] }

    it('selects the proposers hint for a 2-of-3 Safe without proposers', () => {
      const ctx = buildContext(withProposersFlag)

      expect(selectHint(HINTS, HintPlacement.QUEUE_TX_AWAITING_SIGNATURES, ctx)?.id).toBe('proposers')
    })

    it('hides the proposers hint when the PROPOSERS flag is off', () => {
      expect(selectHint(HINTS, HintPlacement.QUEUE_TX_AWAITING_SIGNATURES, buildContext())).toBeUndefined()
    })

    it('hides the proposers hint when the Safe already has proposers', () => {
      const ctx = buildContext({ ...withProposersFlag, proposersCount: 1 })

      expect(selectHint(HINTS, HintPlacement.QUEUE_TX_AWAITING_SIGNATURES, ctx)).toBeUndefined()
    })

    it('selects the batching hint after two recent tx creations', () => {
      const ctx = buildContext({ txCreatedAt: [NOW - 60_000, NOW] })

      expect(selectHint(HINTS, HintPlacement.QUEUE, ctx)?.id).toBe('batching')
      expect(selectHint(HINTS, HintPlacement.QUEUE, buildContext())).toBeUndefined()
    })

    it('selects the creation tip on the Safe creation screen without a loaded Safe', () => {
      const ctx = buildContext({ threshold: 0, ownersCount: 0, proposersCount: undefined })

      expect(selectHint(HINTS, HintPlacement.SAFE_CREATION_LOADING, ctx)?.id).toBe('creation-tip')
    })

    it('selects the address book hint in the queue when the address book is empty', () => {
      expect(selectHint(HINTS, HintPlacement.QUEUE, buildContext({ addressBookCount: 0 }))?.id).toBe('address-book')
    })

    it('prefers the batching hint over the address book hint', () => {
      const ctx = buildContext({ addressBookCount: 0, txCreatedAt: [NOW - 60_000, NOW] })

      expect(selectHint(HINTS, HintPlacement.QUEUE, ctx)?.id).toBe('batching')
    })
  })

  describe('execution screen rotation', () => {
    const select = (overrides: Partial<HintContext>) =>
      selectHint(HINTS, HintPlacement.TX_EXECUTION_LOADING, buildContext(overrides))?.id

    it('picks tips by priority', () => {
      expect(select({ threshold: 1, ownersCount: 1 })).toBe('exec-backup-signer')
      expect(select({ enabledFeatures: [FEATURES.PROPOSERS] })).toBe('exec-proposers')
      expect(select({})).toBe('exec-batching')
    })

    it(`moves to the next tip after ${MAX_LOADING_TIP_SHOWS} shows`, () => {
      const singleOwner = { threshold: 1, ownersCount: 1, enabledFeatures: [FEATURES.PROPOSERS] }

      expect(select({ ...singleOwner, loadingTipShows: { 'exec-backup-signer': MAX_LOADING_TIP_SHOWS - 1 } })).toBe(
        'exec-backup-signer',
      )
      expect(select({ ...singleOwner, loadingTipShows: { 'exec-backup-signer': MAX_LOADING_TIP_SHOWS } })).toBe(
        'exec-batching',
      )
    })

    it('rotates through all eligible tips, then shows none', () => {
      const multisig = { enabledFeatures: [FEATURES.PROPOSERS] }

      expect(select({ ...multisig, loadingTipShows: { 'exec-proposers': MAX_LOADING_TIP_SHOWS } })).toBe(
        'exec-batching',
      )
      expect(
        select({
          ...multisig,
          loadingTipShows: { 'exec-proposers': MAX_LOADING_TIP_SHOWS, 'exec-batching': MAX_LOADING_TIP_SHOWS },
        }),
      ).toBeUndefined()
    })

    it('ignores the inline session limit and cooldown', () => {
      expect(select({ sessionInlineCount: 10, lastInlineShownAt: NOW })).toBe('exec-batching')
    })

    it('leaves inline hints unaffected by loading tip shows', () => {
      const ctx = buildContext({
        enabledFeatures: [FEATURES.PROPOSERS],
        loadingTipShows: { proposers: MAX_LOADING_TIP_SHOWS, 'exec-proposers': MAX_LOADING_TIP_SHOWS },
      })

      expect(selectHint(HINTS, HintPlacement.QUEUE_TX_AWAITING_SIGNATURES, ctx)?.id).toBe('proposers')
    })
  })
})
