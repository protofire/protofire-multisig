import { faker } from '@faker-js/faker'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { HintPlacement, type ExecutedTxKind, type HintContext } from '../types'
import { AppRoutes } from '@/config/routes'
import { addressBookHint } from './addressBook'
import { batchingHint, BATCHING_WINDOW_MS } from './batching'
import { creationTipHint } from './creationTip'
import {
  execAddressBookHint,
  execBackupSignerHint,
  execBatchingHint,
  execProposersHint,
  execRecoveryHint,
} from './executionTips'
import { HINTS } from './index'
import { proposersHint } from './proposers'

const NOW = 1_700_000_000_000
const MINUTE = 60 * 1000

const executedTx = (kind: ExecutedTxKind, recipientKnown = false) => ({ kind, recipientKnown })

const buildContext = (overrides: Partial<HintContext> = {}): HintContext => ({
  chainId: faker.string.numeric(3),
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
})

describe('HINTS catalog', () => {
  it('has unique ids', () => {
    const ids = HINTS.map(({ id }) => id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('contains every hint', () => {
    expect(HINTS).toEqual([
      proposersHint,
      batchingHint,
      addressBookHint,
      creationTipHint,
      execBackupSignerHint,
      execRecoveryHint,
      execAddressBookHint,
      execProposersHint,
      execBatchingHint,
    ])
  })

  it('has a title and body for every hint', () => {
    HINTS.forEach((hint) => {
      expect(hint.title).not.toBe('')
      expect(hint.body).not.toBe('')
    })
  })
})

describe('proposersHint', () => {
  it('is an inline hint on a queued tx awaiting signatures, gated by the proposers flag', () => {
    expect(proposersHint).toMatchObject({
      surface: 'inline',
      placement: HintPlacement.QUEUE_TX_AWAITING_SIGNATURES,
      featureFlag: FEATURES.PROPOSERS,
      cta: { href: '/settings/setup' },
    })
  })

  it.each([
    [2, 3, true],
    [3, 5, true],
    [1, 3, false],
    [2, 2, false],
    [1, 1, false],
  ])('threshold %i with %i owners -> eligible: %s', (threshold, ownersCount, expected) => {
    expect(proposersHint.isEligible(buildContext({ threshold, ownersCount }))).toBe(expected)
  })

  it.each([
    [0, false],
    [1, true],
    [3, true],
    [undefined, true],
  ])('%s proposers -> suppressed: %s', (proposersCount, expected) => {
    expect(proposersHint.isSuppressed(buildContext({ proposersCount }))).toBe(expected)
  })
})

describe('batchingHint', () => {
  it('is an inline hint in the queue without a chain flag', () => {
    expect(batchingHint).toMatchObject({ surface: 'inline', placement: HintPlacement.QUEUE })
    expect(batchingHint.featureFlag).toBeUndefined()
  })

  it.each([
    ['no txs', [], false],
    ['one tx', [NOW - MINUTE], false],
    ['two txs within 10 min', [NOW - 9 * MINUTE, NOW - MINUTE], true],
    ['two txs, one exactly 10 min ago', [NOW - BATCHING_WINDOW_MS, NOW], true],
    ['two txs, one older than 10 min', [NOW - BATCHING_WINDOW_MS - 1, NOW], false],
    ['two old txs', [NOW - 30 * MINUTE, NOW - 25 * MINUTE], false],
    ['three txs, two recent', [NOW - 60 * MINUTE, NOW - 5 * MINUTE, NOW - MINUTE], true],
    ['timestamps in the future', [NOW + MINUTE, NOW + 2 * MINUTE], false],
  ])('%s -> eligible: %s', (_, txCreatedAt, expected) => {
    expect(batchingHint.isEligible(buildContext({ txCreatedAt }))).toBe(expected)
  })

  it('is never suppressed', () => {
    expect(batchingHint.isSuppressed(buildContext({ txCreatedAt: [NOW, NOW] }))).toBe(false)
  })
})

describe('creationTipHint', () => {
  it('is a loading tip on the Safe creation screen without a chain flag or CTA', () => {
    expect(creationTipHint).toMatchObject({ surface: 'loading', placement: HintPlacement.SAFE_CREATION_LOADING })
    expect(creationTipHint.featureFlag).toBeUndefined()
    expect(creationTipHint.cta).toBeUndefined()
  })

  it('is always eligible and never suppressed', () => {
    const ctx = buildContext({ threshold: 1, ownersCount: 1, proposersCount: undefined })
    expect(creationTipHint.isEligible(ctx)).toBe(true)
    expect(creationTipHint.isSuppressed(ctx)).toBe(false)
  })
})

describe('addressBookHint', () => {
  it('is an inline hint in the queue without a chain flag, linking to the address book', () => {
    expect(addressBookHint).toMatchObject({
      surface: 'inline',
      placement: HintPlacement.QUEUE,
      priority: 5,
      cta: { label: 'Open address book', href: AppRoutes.addressBook },
    })
    expect(addressBookHint.featureFlag).toBeUndefined()
  })

  it('ranks below the batching hint in the queue', () => {
    expect(addressBookHint.priority).toBeLessThan(batchingHint.priority)
  })

  it.each([
    [0, true],
    [1, false],
    [5, false],
  ])('%i contacts -> eligible: %s, suppressed: %s', (addressBookCount, expected) => {
    const ctx = buildContext({ addressBookCount })

    expect(addressBookHint.isEligible(ctx)).toBe(expected)
    expect(addressBookHint.isSuppressed(ctx)).toBe(!expected)
  })
})

describe('execution screen tips', () => {
  it.each([
    [execBackupSignerHint.id, execBackupSignerHint, 30],
    [execRecoveryHint.id, execRecoveryHint, 28],
    [execAddressBookHint.id, execAddressBookHint, 25],
    [execProposersHint.id, execProposersHint, 20],
    [execBatchingHint.id, execBatchingHint, 10],
  ])('%s is a loading tip on the execution screen without a CTA', (_, hint, priority) => {
    expect(hint).toMatchObject({ surface: 'loading', placement: HintPlacement.TX_EXECUTION_LOADING, priority })
    expect(hint.cta).toBeUndefined()
  })

  describe('execBackupSignerHint', () => {
    it('has no chain flag', () => {
      expect(execBackupSignerHint.featureFlag).toBeUndefined()
    })

    it.each([
      [0, false],
      [1, true],
      [2, false],
      [5, false],
    ])('%i owners -> eligible: %s', (ownersCount, expected) => {
      expect(execBackupSignerHint.isEligible(buildContext({ threshold: 1, ownersCount }))).toBe(expected)
    })

    it.each([
      [undefined, false],
      ['transfer-out', false],
      ['batch', false],
      ['other', false],
      ['owners', true],
    ] as const)('executed tx %s -> suppressed: %s', (kind, expected) => {
      const ctx = buildContext({ threshold: 1, ownersCount: 1, executedTx: kind && executedTx(kind) })

      expect(execBackupSignerHint.isSuppressed(ctx)).toBe(expected)
    })
  })

  describe('execRecoveryHint', () => {
    const recoveryContext = (overrides: Partial<HintContext> = {}) =>
      buildContext({
        executedTx: executedTx('owners'),
        isRecoveryLoaded: true,
        isRecoveryUnavailable: false,
        recoveryModulesCount: 0,
        ...overrides,
      })

    it('is gated by the recovery flag', () => {
      expect(execRecoveryHint.featureFlag).toBe(FEATURES.RECOVERY)
    })

    it('is eligible after an owners change in a Safe without recovery', () => {
      const ctx = recoveryContext()

      expect(execRecoveryHint.isEligible(ctx)).toBe(true)
      expect(execRecoveryHint.isSuppressed(ctx)).toBe(false)
    })

    it.each(['transfer-out', 'batch', 'other'] as const)('is not eligible after a %s tx', (kind) => {
      expect(execRecoveryHint.isEligible(recoveryContext({ executedTx: executedTx(kind) }))).toBe(false)
    })

    it.each([
      [1, false],
      [2, false],
      [undefined, false],
    ])('%s recovery modules -> eligible: %s', (recoveryModulesCount, expected) => {
      expect(execRecoveryHint.isEligible(recoveryContext({ recoveryModulesCount }))).toBe(expected)
    })

    it('is suppressed while recovery is not loaded', () => {
      expect(execRecoveryHint.isSuppressed(recoveryContext({ isRecoveryLoaded: false }))).toBe(true)
    })

    it('is suppressed while recovery is unavailable', () => {
      expect(execRecoveryHint.isSuppressed(recoveryContext({ isRecoveryUnavailable: true }))).toBe(true)
    })

    it('is suppressed while the executed tx is loading', () => {
      const ctx = recoveryContext({ executedTx: undefined })

      expect(execRecoveryHint.isEligible(ctx)).toBe(false)
      expect(execRecoveryHint.isSuppressed(ctx)).toBe(true)
    })
  })

  describe('execAddressBookHint', () => {
    it('has no chain flag', () => {
      expect(execAddressBookHint.featureFlag).toBeUndefined()
    })

    it.each([
      ['transfer-out', false, true],
      ['transfer-out', true, false],
      ['owners', false, false],
      ['batch', false, false],
      ['other', false, false],
    ] as const)('%s tx, recipient known: %s -> eligible: %s', (kind, recipientKnown, expected) => {
      expect(execAddressBookHint.isEligible(buildContext({ executedTx: executedTx(kind, recipientKnown) }))).toBe(
        expected,
      )
    })

    it('is not suppressed once the executed tx is known', () => {
      expect(execAddressBookHint.isSuppressed(buildContext({ executedTx: executedTx('transfer-out') }))).toBe(false)
    })

    it('is suppressed while the executed tx is loading', () => {
      const ctx = buildContext({ executedTx: undefined })

      expect(execAddressBookHint.isEligible(ctx)).toBe(false)
      expect(execAddressBookHint.isSuppressed(ctx)).toBe(true)
    })
  })

  describe('execProposersHint', () => {
    it('is gated by the proposers flag', () => {
      expect(execProposersHint.featureFlag).toBe(FEATURES.PROPOSERS)
    })

    it.each([
      [2, 3, true],
      [3, 5, true],
      [1, 3, false],
      [2, 2, false],
      [1, 1, false],
    ])('threshold %i with %i owners -> eligible: %s', (threshold, ownersCount, expected) => {
      expect(execProposersHint.isEligible(buildContext({ threshold, ownersCount }))).toBe(expected)
    })

    it.each([
      [0, false],
      [1, true],
      [undefined, true],
    ])('%s proposers -> suppressed: %s', (proposersCount, expected) => {
      expect(execProposersHint.isSuppressed(buildContext({ proposersCount }))).toBe(expected)
    })
  })

  describe('execBatchingHint', () => {
    it('has no chain flag', () => {
      expect(execBatchingHint.featureFlag).toBeUndefined()
    })

    it('is always eligible and not suppressed without tx details (fallback)', () => {
      const ctx = buildContext({ threshold: 0, ownersCount: 0, proposersCount: undefined, txCreatedAt: [] })

      expect(execBatchingHint.isEligible(ctx)).toBe(true)
      expect(execBatchingHint.isSuppressed(ctx)).toBe(false)
    })

    it.each([
      ['batch', true],
      ['transfer-out', false],
      ['owners', false],
      ['other', false],
    ] as const)('executed tx %s -> suppressed: %s', (kind, expected) => {
      expect(execBatchingHint.isSuppressed(buildContext({ executedTx: executedTx(kind) }))).toBe(expected)
    })
  })
})
