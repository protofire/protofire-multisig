import { faker } from '@faker-js/faker'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { HINTS } from '../catalog'
import { HintPlacement, type Hint, type HintContext } from '../types'
import { MAX_INLINE_HINTS_PER_SESSION, MAX_LOADING_TIP_SHOWS } from '../constants'
import { debugFatigueRules, getHintDebugRows } from './debug'

const NOW = 1_700_000_000_000

const buildContext = (overrides: Partial<HintContext> = {}): HintContext => ({
  chainId: faker.string.numeric(3),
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

const rowOf = (rows: ReturnType<typeof getHintDebugRows>, id: Hint['id']) => rows.find((row) => row.hint.id === id)

describe('debugFatigueRules', () => {
  it('skips the frequency rules for inline hints', () => {
    const ctx = buildContext({
      visitCount: 1,
      sessionInlineCount: MAX_INLINE_HINTS_PER_SESSION,
      lastInlineShownAt: NOW,
    })

    expect(debugFatigueRules(buildHint(), ctx)).toBe(true)
  })

  it('skips the show cap for loading tips', () => {
    const ctx = buildContext({ visitCount: 1, loadingTipShows: { 'creation-tip': MAX_LOADING_TIP_SHOWS } })

    expect(debugFatigueRules(buildHint({ id: 'creation-tip', surface: 'loading' }), ctx)).toBe(true)
  })

  it.each([
    ['dismissed', { status: 'dismissed' }],
    ['done', { status: 'done' }],
    ['snoozed', { status: 'snoozed', until: NOW + 1 }],
  ] as const)('respects a %s hint', (_, state) => {
    const ctx = buildContext({ hintStates: { proposers: state } })

    expect(debugFatigueRules(buildHint(), ctx)).toBe(false)
  })

  it('shows a hint again once its snooze has expired', () => {
    const ctx = buildContext({ hintStates: { proposers: { status: 'snoozed', until: NOW } } })

    expect(debugFatigueRules(buildHint(), ctx)).toBe(true)
  })
})

describe('getHintDebugRows', () => {
  it('returns one row per hint, in catalog order', () => {
    const rows = getHintDebugRows(HINTS, buildContext())

    expect(rows.map((row) => row.hint.id)).toEqual(HINTS.map((hint) => hint.id))
  })

  it('marks the highest-priority showable hint of each placement as selected', () => {
    const rows = getHintDebugRows(HINTS, buildContext({ addressBookCount: 0 }))

    expect(rows.filter((row) => row.isSelected).map((row) => row.hint.id)).toEqual([
      'proposers',
      'batching',
      'creation-tip',
      'exec-proposers',
    ])
    ;(['address-book', 'exec-batching'] as const).forEach((id) =>
      expect(rowOf(rows, id)).toMatchObject({
        isFlagEnabled: true,
        isEligible: true,
        isSuppressed: false,
        passesFatigue: true,
        state: undefined,
        isSelected: false,
      }),
    )
  })

  it('reports each rule separately', () => {
    const rows = getHintDebugRows(
      HINTS,
      buildContext({ enabledFeatures: [FEATURES.FEATURE_HINTS], proposersCount: 2, txCreatedAt: [] }),
    )

    expect(rowOf(rows, 'proposers')).toMatchObject({ isFlagEnabled: false, isSuppressed: true, isSelected: false })
    expect(rowOf(rows, 'batching')).toMatchObject({ isFlagEnabled: true, isEligible: false, isSelected: false })
  })

  it('reports the real fatigue result and stored state, and selects with the given fatigue check', () => {
    const ctx = buildContext({ visitCount: 1, hintStates: { batching: { status: 'dismissed' } } })

    expect(rowOf(getHintDebugRows(HINTS, ctx), 'proposers')).toMatchObject({
      passesFatigue: false,
      isSelected: false,
    })
    expect(rowOf(getHintDebugRows(HINTS, ctx, debugFatigueRules), 'proposers')).toMatchObject({
      passesFatigue: false,
      isSelected: true,
    })
    expect(rowOf(getHintDebugRows(HINTS, ctx, debugFatigueRules), 'batching')).toMatchObject({
      passesFatigue: false,
      state: { status: 'dismissed' },
      isSelected: false,
    })
  })

  it('hides an expired snooze', () => {
    const ctx = buildContext({ hintStates: { batching: { status: 'snoozed', until: NOW } } })

    expect(rowOf(getHintDebugRows(HINTS, ctx), 'batching')?.state).toBeUndefined()
  })

  it('marks only the highest-priority hint of a placement as selected', () => {
    const low = buildHint({ id: 'batching', priority: 10 })
    const high = buildHint({ id: 'proposers', priority: 20 })

    const rows = getHintDebugRows([low, high], buildContext())

    expect(rowOf(rows, 'proposers')?.isSelected).toBe(true)
    expect(rowOf(rows, 'batching')?.isSelected).toBe(false)
  })
})
