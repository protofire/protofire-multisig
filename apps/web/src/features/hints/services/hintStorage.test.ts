import { act, renderHook } from '@testing-library/react'
import { faker } from '@faker-js/faker'
import type * as HintStorage from './hintStorage'
import {
  HINTS_STORAGE_KEY,
  MAX_TX_CREATIONS_PER_SAFE,
  getHintsState,
  getSessionInlineCount,
  getSessionShownHintIds,
  incrementSessionInlineCount,
  isHintStateActive,
  recordInlineHintShown,
  recordLoadingTipShown,
  recordSafeVisit,
  recordSessionSafeVisit,
  recordTxCreation,
  resetHintsStorage,
  selectHintState,
  selectLastInlineShownAt,
  selectLoadingTipShows,
  selectScopeHintStates,
  selectTxCreatedAt,
  selectVisitCount,
  setHintState,
  setLastInlineShownAt,
  useHintsState,
  useSessionInlineCount,
  useSessionShownHintIds,
  useTxCreatedAt,
  type HintScope,
} from './hintStorage'

const CHAIN_ID = '1'
const NOW = 1_700_000_000_000
const STORAGE_KEY = `SAFE_v2__${HINTS_STORAGE_KEY}`

const readPersisted = () => JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null')

type HintStorageModule = typeof HintStorage

// Loads a fresh copy of the module, as after a page reload
const reloadModule = (): HintStorageModule => {
  let fresh: HintStorageModule | undefined
  jest.isolateModules(() => {
    fresh = require('./hintStorage')
  })
  return fresh as HintStorageModule
}

describe('hintStorage', () => {
  const safeAddress = faker.finance.ethereumAddress()
  const signerAddress = faker.finance.ethereumAddress()
  const scope: HintScope = { chainId: CHAIN_ID, safeAddress, signerAddress }

  const hintStateOf = (s: HintScope = scope, now = NOW) => selectHintState(getHintsState(), s, 'proposers', now)

  beforeEach(() => {
    act(() => resetHintsStorage())
    window.localStorage.clear()
  })

  describe('hint state', () => {
    it('is undefined when nothing was stored', () => {
      expect(hintStateOf()).toBeUndefined()
    })

    it.each([{ status: 'dismissed' as const }, { status: 'done' as const }])('reads back $status', (hintState) => {
      setHintState(scope, 'proposers', hintState)

      expect(hintStateOf()).toEqual(hintState)
      expect(selectHintState(getHintsState(), scope, 'batching', NOW)).toBeUndefined()
    })

    it('overwrites the previous state of a hint', () => {
      setHintState(scope, 'proposers', { status: 'snoozed', until: NOW + 1000 })
      setHintState(scope, 'proposers', { status: 'done' })

      expect(hintStateOf()).toEqual({ status: 'done' })
    })

    it('persists to localStorage', () => {
      setHintState(scope, 'proposers', { status: 'dismissed' })

      expect(Object.values(readPersisted().hints)).toEqual([{ proposers: { status: 'dismissed' } }])
    })
  })

  describe('snooze expiry', () => {
    const until = NOW + 14 * 24 * 60 * 60 * 1000

    beforeEach(() => {
      setHintState(scope, 'proposers', { status: 'snoozed', until })
    })

    it('is snoozed before the until time', () => {
      expect(hintStateOf(scope, NOW)).toEqual({ status: 'snoozed', until })
      expect(hintStateOf(scope, until - 1)).toEqual({ status: 'snoozed', until })
    })

    it('expires at and after the until time', () => {
      expect(hintStateOf(scope, until)).toBeUndefined()
      expect(hintStateOf(scope, until + 1)).toBeUndefined()
    })

    it('does not affect a dismissed hint', () => {
      setHintState(scope, 'batching', { status: 'dismissed' })

      expect(selectHintState(getHintsState(), scope, 'batching', until + 1)).toEqual({ status: 'dismissed' })
    })
  })

  describe('key isolation', () => {
    beforeEach(() => {
      setHintState(scope, 'proposers', { status: 'dismissed' })
    })

    it('isolates signers', () => {
      expect(hintStateOf({ ...scope, signerAddress: faker.finance.ethereumAddress() })).toBeUndefined()
      expect(hintStateOf({ ...scope, signerAddress: undefined })).toBeUndefined()
    })

    it('isolates Safes', () => {
      expect(hintStateOf({ ...scope, safeAddress: faker.finance.ethereumAddress() })).toBeUndefined()
    })

    it('isolates chains', () => {
      expect(hintStateOf({ ...scope, chainId: '137' })).toBeUndefined()
    })

    it('matches addresses case-insensitively', () => {
      expect(
        hintStateOf({
          chainId: CHAIN_ID,
          safeAddress: safeAddress.toUpperCase(),
          signerAddress: signerAddress.toUpperCase(),
        }),
      ).toEqual({ status: 'dismissed' })
    })

    it('stores state without a connected signer separately', () => {
      const noSigner = { ...scope, signerAddress: undefined }
      setHintState(noSigner, 'proposers', { status: 'done' })

      expect(hintStateOf(noSigner)).toEqual({ status: 'done' })
      expect(hintStateOf()).toEqual({ status: 'dismissed' })
    })

    it('isolates visits and tx creations per Safe and chain', () => {
      recordSafeVisit(CHAIN_ID, safeAddress)
      recordTxCreation(CHAIN_ID, safeAddress, NOW)

      const state = getHintsState()
      const otherSafe = faker.finance.ethereumAddress()
      expect(selectVisitCount(state, CHAIN_ID, otherSafe)).toBe(0)
      expect(selectVisitCount(state, '137', safeAddress)).toBe(0)
      expect(selectTxCreatedAt(state, CHAIN_ID, otherSafe)).toEqual([])
      expect(selectTxCreatedAt(state, '137', safeAddress)).toEqual([])
    })
  })

  describe('visit counter', () => {
    it('starts at 0 and increments per Safe', () => {
      expect(selectVisitCount(getHintsState(), CHAIN_ID, safeAddress)).toBe(0)

      recordSafeVisit(CHAIN_ID, safeAddress)
      recordSafeVisit(CHAIN_ID, safeAddress.toUpperCase())

      expect(selectVisitCount(getHintsState(), CHAIN_ID, safeAddress)).toBe(2)
    })
  })

  describe('lastInlineShownAt', () => {
    it('is global and undefined by default', () => {
      expect(selectLastInlineShownAt(getHintsState())).toBeUndefined()

      setLastInlineShownAt(NOW)

      expect(selectLastInlineShownAt(getHintsState())).toBe(NOW)
      expect(readPersisted().lastInlineShownAt).toBe(NOW)
    })

    it('defaults to now', () => {
      jest.spyOn(Date, 'now').mockReturnValue(NOW)
      setLastInlineShownAt()

      expect(selectLastInlineShownAt(getHintsState())).toBe(NOW)
      jest.restoreAllMocks()
    })
  })

  describe('tx creations', () => {
    it('records creation times and re-renders', () => {
      const { result } = renderHook(() => useTxCreatedAt(CHAIN_ID, safeAddress))
      expect(result.current).toEqual([])

      act(() => {
        recordTxCreation(CHAIN_ID, safeAddress, 100)
        recordTxCreation(CHAIN_ID, safeAddress, 200)
      })

      expect(result.current).toEqual([100, 200])
    })

    it(`keeps only the last ${MAX_TX_CREATIONS_PER_SAFE} creations`, () => {
      const times = Array.from({ length: MAX_TX_CREATIONS_PER_SAFE + 3 }, (_, i) => i)
      times.forEach((time) => recordTxCreation(CHAIN_ID, safeAddress, time))

      expect(selectTxCreatedAt(getHintsState(), CHAIN_ID, safeAddress)).toEqual(times.slice(-MAX_TX_CREATIONS_PER_SAFE))
    })

    it('defaults the creation time to now', () => {
      jest.spyOn(Date, 'now').mockReturnValue(NOW)
      recordTxCreation(CHAIN_ID, safeAddress)

      expect(selectTxCreatedAt(getHintsState(), CHAIN_ID, safeAddress)).toEqual([NOW])
      jest.restoreAllMocks()
    })
  })

  describe('session counter', () => {
    it('counts in memory only', () => {
      const { result } = renderHook(() => useSessionInlineCount())
      expect(result.current).toBe(0)

      act(() => {
        incrementSessionInlineCount()
        incrementSessionInlineCount()
      })

      expect(result.current).toBe(2)
      expect(getSessionInlineCount()).toBe(2)
      expect(window.localStorage.length).toBe(0)
    })

    it('resets on reload', () => {
      incrementSessionInlineCount()

      expect(reloadModule().getSessionInlineCount()).toBe(0)
    })
  })

  describe('isHintStateActive', () => {
    it.each([
      ['no state', undefined, false],
      ['dismissed', { status: 'dismissed' as const }, true],
      ['done', { status: 'done' as const }, true],
      ['snoozed into the future', { status: 'snoozed' as const, until: NOW + 1 }, true],
      ['snooze ending now', { status: 'snoozed' as const, until: NOW }, false],
      ['expired snooze', { status: 'snoozed' as const, until: NOW - 1 }, false],
    ])('%s -> %s', (_, hintState, expected) => {
      expect(isHintStateActive(hintState, NOW)).toBe(expected)
    })
  })

  describe('selectScopeHintStates', () => {
    it('returns every stored hint state of the scope, including expired snoozes', () => {
      setHintState(scope, 'proposers', { status: 'snoozed', until: NOW - 1 })
      setHintState(scope, 'batching', { status: 'done' })
      setHintState({ ...scope, signerAddress: faker.finance.ethereumAddress() }, 'creation-tip', { status: 'done' })

      expect(selectScopeHintStates(getHintsState(), scope)).toEqual({
        proposers: { status: 'snoozed', until: NOW - 1 },
        batching: { status: 'done' },
      })
    })

    it('returns a stable empty object for an unknown scope', () => {
      const state = getHintsState()

      expect(selectScopeHintStates(state, scope)).toEqual({})
      expect(selectScopeHintStates(state, scope)).toBe(selectScopeHintStates(state, scope))
    })
  })

  describe('recordInlineHintShown', () => {
    it('counts the hint, remembers it and starts the cooldown', () => {
      const { result } = renderHook(() => useSessionShownHintIds())

      act(() => recordInlineHintShown('proposers', NOW))

      expect(result.current).toEqual(['proposers'])
      expect(getSessionInlineCount()).toBe(1)
      expect(selectLastInlineShownAt(getHintsState())).toBe(NOW)
    })

    it('counts each hint once per session', () => {
      recordInlineHintShown('proposers', NOW)
      recordInlineHintShown('proposers', NOW + 1000)
      recordInlineHintShown('batching', NOW + 2000)

      expect(getSessionShownHintIds()).toEqual(['proposers', 'batching'])
      expect(getSessionInlineCount()).toBe(2)
      expect(selectLastInlineShownAt(getHintsState())).toBe(NOW + 2000)
    })

    it('keeps the shown hints in memory only', () => {
      recordInlineHintShown('proposers', NOW)

      const fresh = reloadModule()

      expect(fresh.getSessionShownHintIds()).toEqual([])
      expect(fresh.selectLastInlineShownAt(fresh.getHintsState())).toBe(NOW)
    })
  })

  describe('recordSessionSafeVisit', () => {
    it('counts a Safe once per page load', () => {
      recordSessionSafeVisit(CHAIN_ID, safeAddress)
      recordSessionSafeVisit(CHAIN_ID, safeAddress.toUpperCase().replace('0X', '0x'))

      expect(selectVisitCount(getHintsState(), CHAIN_ID, safeAddress)).toBe(1)
    })

    it('counts again after a reload', () => {
      recordSessionSafeVisit(CHAIN_ID, safeAddress)

      const fresh = reloadModule()
      fresh.recordSessionSafeVisit(CHAIN_ID, safeAddress)

      expect(fresh.selectVisitCount(fresh.getHintsState(), CHAIN_ID, safeAddress)).toBe(2)
    })

    it('counts other Safes and chains separately', () => {
      recordSessionSafeVisit(CHAIN_ID, safeAddress)
      recordSessionSafeVisit('5', safeAddress)

      expect(selectVisitCount(getHintsState(), CHAIN_ID, safeAddress)).toBe(1)
      expect(selectVisitCount(getHintsState(), '5', safeAddress)).toBe(1)
    })
  })

  describe('loading tip shows', () => {
    const showsOf = (chainId = CHAIN_ID, address = safeAddress) =>
      selectLoadingTipShows(getHintsState(), chainId, address)

    it('starts with no shows', () => {
      expect(showsOf()).toEqual({})
    })

    it('counts each loading tip separately', () => {
      recordLoadingTipShown(CHAIN_ID, safeAddress, 'exec-batching')
      recordLoadingTipShown(CHAIN_ID, safeAddress, 'exec-batching')
      recordLoadingTipShown(CHAIN_ID, safeAddress, 'exec-proposers')

      expect(showsOf()).toEqual({ 'exec-batching': 2, 'exec-proposers': 1 })
    })

    it('isolates Safes and chains, and matches addresses case-insensitively', () => {
      recordLoadingTipShown(CHAIN_ID, safeAddress.toUpperCase().replace('0X', '0x'), 'exec-batching')
      recordLoadingTipShown('5', safeAddress, 'exec-batching')

      expect(showsOf()).toEqual({ 'exec-batching': 1 })
      expect(showsOf('5')).toEqual({ 'exec-batching': 1 })
      expect(showsOf(CHAIN_ID, faker.finance.ethereumAddress())).toEqual({})
    })

    it('counts per chain without an open Safe', () => {
      recordLoadingTipShown(CHAIN_ID, '', 'creation-tip')

      expect(showsOf(CHAIN_ID, '')).toEqual({ 'creation-tip': 1 })
      expect(showsOf()).toEqual({})
    })

    it('persists to localStorage', () => {
      recordLoadingTipShown(CHAIN_ID, safeAddress, 'exec-batching')

      expect(readPersisted().loadingTipShows).toEqual({
        [`${CHAIN_ID}:${safeAddress.toLowerCase()}`]: { 'exec-batching': 1 },
      })
    })
  })

  describe('persistence', () => {
    it('restores persisted state after a reload', () => {
      setHintState(scope, 'proposers', { status: 'snoozed', until: NOW + 1000 })
      recordSafeVisit(CHAIN_ID, safeAddress)
      recordTxCreation(CHAIN_ID, safeAddress, NOW)
      setLastInlineShownAt(NOW)
      recordLoadingTipShown(CHAIN_ID, safeAddress, 'exec-batching')

      const fresh = reloadModule()
      const state = fresh.getHintsState()

      expect(fresh.selectHintState(state, scope, 'proposers', NOW)).toEqual({ status: 'snoozed', until: NOW + 1000 })
      expect(fresh.selectVisitCount(state, CHAIN_ID, safeAddress)).toBe(1)
      expect(fresh.selectTxCreatedAt(state, CHAIN_ID, safeAddress)).toEqual([NOW])
      expect(fresh.selectLastInlineShownAt(state)).toBe(NOW)
      expect(fresh.selectLoadingTipShows(state, CHAIN_ID, safeAddress)).toEqual({ 'exec-batching': 1 })
    })

    it.each([['"not an object"'], ['[]'], ['{"hints":5,"visits":null,"lastInlineShownAt":"x"}'], ['{broken json']])(
      'falls back to empty state for invalid data %s',
      (raw) => {
        jest.spyOn(console, 'error').mockImplementation(() => {})
        window.localStorage.setItem(STORAGE_KEY, raw)

        expect(reloadModule().getHintsState()).toEqual({
          hints: {},
          visits: {},
          txCreations: {},
          loadingTipShows: {},
          lastInlineShownAt: undefined,
        })
        jest.restoreAllMocks()
      },
    )
  })

  describe('reset', () => {
    it('clears stored state, localStorage and the session counter', () => {
      const { result } = renderHook(() => useHintsState())
      act(() => {
        setHintState(scope, 'proposers', { status: 'dismissed' })
        recordSafeVisit(CHAIN_ID, safeAddress)
        setLastInlineShownAt(NOW)
        incrementSessionInlineCount()
        recordInlineHintShown('batching', NOW)
        recordLoadingTipShown(CHAIN_ID, safeAddress, 'exec-batching')
      })

      act(() => resetHintsStorage())

      expect(hintStateOf()).toBeUndefined()
      expect(result.current.visits).toEqual({})
      expect(result.current.loadingTipShows).toEqual({})
      expect(selectLastInlineShownAt(result.current)).toBeUndefined()
      expect(getSessionInlineCount()).toBe(0)
      expect(getSessionShownHintIds()).toEqual([])
      expect(window.localStorage.getItem(STORAGE_KEY)).toBeNull()
    })

    it('lets a Safe be counted again in the same page load', () => {
      recordSessionSafeVisit(CHAIN_ID, safeAddress)

      resetHintsStorage()
      recordSessionSafeVisit(CHAIN_ID, safeAddress)

      expect(selectVisitCount(getHintsState(), CHAIN_ID, safeAddress)).toBe(1)
    })
  })

  describe('other tabs', () => {
    const otherTabState = {
      hints: {
        [`${CHAIN_ID}:${safeAddress.toLowerCase()}:${signerAddress.toLowerCase()}`]: {
          proposers: { status: 'dismissed' },
        },
      },
      visits: {},
      txCreations: {},
      loadingTipShows: {},
    }

    it('keeps a dismissal written by another tab when this tab writes', () => {
      recordSafeVisit(CHAIN_ID, safeAddress)
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(otherTabState))

      recordSafeVisit(CHAIN_ID, safeAddress)

      expect(hintStateOf()).toEqual({ status: 'dismissed' })
      expect(readPersisted().hints).toEqual(otherTabState.hints)
      expect(selectVisitCount(getHintsState(), CHAIN_ID, safeAddress)).toBe(1)
    })

    it('updates the in-memory state on a storage event', () => {
      const { result } = renderHook(() => useHintsState())
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(otherTabState))

      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }))
      })

      expect(hintStateOf()).toEqual({ status: 'dismissed' })
      expect(selectHintState(result.current, scope, 'proposers', NOW)).toEqual({ status: 'dismissed' })
    })

    it('ignores storage events for other keys', () => {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(otherTabState))

      act(() => {
        window.dispatchEvent(new StorageEvent('storage', { key: 'SAFE_v2__somethingElse' }))
      })

      expect(hintStateOf()).toBeUndefined()
    })
  })
})
