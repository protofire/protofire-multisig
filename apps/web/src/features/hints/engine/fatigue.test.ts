import { faker } from '@faker-js/faker'
import { FEATURES } from '@safe-global/utils/utils/chains'
import {
  HINT_SNOOZE_MS,
  INLINE_HINT_COOLDOWN_MS,
  MAX_INLINE_HINTS_PER_SESSION,
  MAX_LOADING_TIP_SHOWS,
  NO_HINTS_FIRST_SAFE_VISITS,
} from '../constants'
import { HintPlacement, type Hint, type HintContext, type HintSurface } from '../types'
import {
  getSnoozeUntil,
  isClosedByUser,
  isInCooldown,
  isLoadingTipCapReached,
  isSessionLimitReached,
  isWithinFirstSafeVisits,
  passesFatigueRules,
} from './fatigue'

const NOW = 1_700_000_000_000
const DAY = 24 * 60 * 60 * 1000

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
  visitCount: NO_HINTS_FIRST_SAFE_VISITS + 1,
  lastInlineShownAt: undefined,
  sessionInlineCount: 0,
  sessionShownHintIds: [],
  now: NOW,
  ...overrides,
})

const buildHint = (surface: HintSurface = 'inline'): Hint => ({
  id: 'proposers',
  surface,
  placement: HintPlacement.QUEUE,
  priority: 10,
  isEligible: () => true,
  isSuppressed: () => false,
  title: faker.lorem.words(3),
  body: faker.lorem.sentence(),
})

const SURFACES: HintSurface[] = ['inline', 'loading']

describe('fatigue rules', () => {
  it('uses the product values', () => {
    expect(MAX_INLINE_HINTS_PER_SESSION).toBe(2)
    expect(INLINE_HINT_COOLDOWN_MS).toBe(5 * DAY)
    expect(NO_HINTS_FIRST_SAFE_VISITS).toBe(3)
    expect(HINT_SNOOZE_MS).toBe(14 * DAY)
    expect(MAX_LOADING_TIP_SHOWS).toBe(3)
  })

  it.each(SURFACES)('lets a fresh %s hint through', (surface) => {
    expect(passesFatigueRules(buildHint(surface), buildContext())).toBe(true)
  })

  describe('dismissed, done and snoozed', () => {
    it.each(SURFACES)('never shows a dismissed %s hint again', (surface) => {
      const ctx = buildContext({ hintStates: { proposers: { status: 'dismissed' } }, now: NOW + 365 * DAY })

      expect(isClosedByUser(buildHint(surface), ctx)).toBe(true)
      expect(passesFatigueRules(buildHint(surface), ctx)).toBe(false)
    })

    it.each(SURFACES)('never shows a done %s hint again', (surface) => {
      const ctx = buildContext({ hintStates: { proposers: { status: 'done' } }, now: NOW + 365 * DAY })

      expect(passesFatigueRules(buildHint(surface), ctx)).toBe(false)
    })

    it.each(SURFACES)('hides a snoozed %s hint until the snooze ends', (surface) => {
      const hintStates = { proposers: { status: 'snoozed' as const, until: getSnoozeUntil(NOW) } }

      expect(passesFatigueRules(buildHint(surface), buildContext({ hintStates }))).toBe(false)
      expect(passesFatigueRules(buildHint(surface), buildContext({ hintStates, now: NOW + 14 * DAY - 1 }))).toBe(false)
      expect(passesFatigueRules(buildHint(surface), buildContext({ hintStates, now: NOW + 14 * DAY }))).toBe(true)
    })

    it('only looks at the state of the hint being checked', () => {
      const ctx = buildContext({ hintStates: { batching: { status: 'dismissed' } } })

      expect(passesFatigueRules(buildHint(), ctx)).toBe(true)
    })

    it('snoozes for 14 days', () => {
      expect(getSnoozeUntil(NOW)).toBe(NOW + 14 * DAY)
    })
  })

  describe('first visits to a Safe', () => {
    it.each([
      [0, false],
      [1, false],
      [3, false],
      [4, true],
      [10, true],
    ])('visit %i -> shows: %s', (visitCount, expected) => {
      const ctx = buildContext({ visitCount })

      expect(isWithinFirstSafeVisits(ctx)).toBe(!expected)
      SURFACES.forEach((surface) => expect(passesFatigueRules(buildHint(surface), ctx)).toBe(expected))
    })

    it('does not apply without an open Safe (e.g. the Safe creation screen)', () => {
      const ctx = buildContext({ visitCount: undefined })

      expect(isWithinFirstSafeVisits(ctx)).toBe(false)
      expect(passesFatigueRules(buildHint('loading'), ctx)).toBe(true)
    })
  })

  describe('session limit', () => {
    it.each([
      [0, true],
      [1, true],
      [2, false],
      [3, false],
    ])('%i inline hints shown this session -> inline shows: %s', (sessionInlineCount, expected) => {
      const ctx = buildContext({ sessionInlineCount })

      expect(isSessionLimitReached(ctx)).toBe(!expected)
      expect(passesFatigueRules(buildHint('inline'), ctx)).toBe(expected)
    })

    it('exempts loading tips', () => {
      const ctx = buildContext({ sessionInlineCount: MAX_INLINE_HINTS_PER_SESSION + 5 })

      expect(passesFatigueRules(buildHint('loading'), ctx)).toBe(true)
    })
  })

  describe('cooldown after an inline hint', () => {
    it.each([
      ['never shown', undefined, true],
      ['shown just now', NOW, false],
      ['shown 4 days ago', NOW - 4 * DAY, false],
      ['shown just under 5 days ago', NOW - 5 * DAY + 1, false],
      ['shown exactly 5 days ago', NOW - 5 * DAY, true],
      ['shown 30 days ago', NOW - 30 * DAY, true],
    ])('%s -> inline shows: %s', (_, lastInlineShownAt, expected) => {
      const ctx = buildContext({ lastInlineShownAt })

      expect(isInCooldown(ctx)).toBe(!expected)
      expect(passesFatigueRules(buildHint('inline'), ctx)).toBe(expected)
    })

    it('exempts loading tips', () => {
      const ctx = buildContext({ lastInlineShownAt: NOW })

      expect(passesFatigueRules(buildHint('loading'), ctx)).toBe(true)
    })
  })

  describe('loading tip show cap (rotation)', () => {
    it.each([
      [undefined, true],
      [0, true],
      [1, true],
      [2, true],
      [3, false],
      [5, false],
    ])('loading tip shown %s times -> shows: %s', (shows, expected) => {
      const ctx = buildContext({ loadingTipShows: shows === undefined ? {} : { proposers: shows } })

      expect(isLoadingTipCapReached(buildHint('loading'), ctx)).toBe(!expected)
      expect(passesFatigueRules(buildHint('loading'), ctx)).toBe(expected)
    })

    it('only counts the shows of the hint being checked', () => {
      const ctx = buildContext({ loadingTipShows: { batching: MAX_LOADING_TIP_SHOWS } })

      expect(passesFatigueRules(buildHint('loading'), ctx)).toBe(true)
    })

    it('does not affect inline hints', () => {
      const ctx = buildContext({ loadingTipShows: { proposers: MAX_LOADING_TIP_SHOWS + 1 } })

      expect(passesFatigueRules(buildHint('inline'), ctx)).toBe(true)
    })

    it('keeps the inline limits unaffected for inline hints', () => {
      const ctx = buildContext({ loadingTipShows: {}, sessionInlineCount: MAX_INLINE_HINTS_PER_SESSION })

      expect(passesFatigueRules(buildHint('inline'), ctx)).toBe(false)
      expect(passesFatigueRules(buildHint('loading'), ctx)).toBe(true)
    })
  })

  describe('a hint already shown this session', () => {
    it('keeps showing despite the cooldown and session limit it started', () => {
      const ctx = buildContext({
        sessionShownHintIds: ['proposers'],
        sessionInlineCount: MAX_INLINE_HINTS_PER_SESSION,
        lastInlineShownAt: NOW,
      })

      expect(passesFatigueRules(buildHint(), ctx)).toBe(true)
    })

    it('does not let other inline hints through', () => {
      const ctx = buildContext({ sessionShownHintIds: ['batching'], sessionInlineCount: 1, lastInlineShownAt: NOW })

      expect(passesFatigueRules(buildHint(), ctx)).toBe(false)
    })

    it('still hides once the user dismisses it', () => {
      const ctx = buildContext({
        sessionShownHintIds: ['proposers'],
        sessionInlineCount: 1,
        hintStates: { proposers: { status: 'dismissed' } },
      })

      expect(passesFatigueRules(buildHint(), ctx)).toBe(false)
    })
  })
})
