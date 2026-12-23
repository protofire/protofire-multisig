import ExternalStore from '@safe-global/utils/services/ExternalStore'
import local, { localItem } from '@/services/local-storage/local'
import type { HintId, HintState } from '../types'

/**
 * The only place that touches localStorage for hints.
 * Everything lives under one key (`SAFE_v2__featureHints`) and is cached in memory,
 * so reads are cheap and React hooks re-render on writes.
 */

export const HINTS_STORAGE_KEY = 'featureHints'

// Only the most recent creations matter for behaviour signals
export const MAX_TX_CREATIONS_PER_SAFE = 10

export type { HintState }

export type HintStatus = HintState['status']

// Hint state belongs to one signer in one Safe on one chain
export type HintScope = {
  chainId: string
  safeAddress: string
  signerAddress: string | undefined
}

export type HintsState = {
  // `${chainId}:${safeAddress}:${signerAddress}` → hint id → state
  hints: Record<string, Partial<Record<HintId, HintState>>>
  // `${chainId}:${safeAddress}` → number of visits
  visits: Record<string, number>
  // `${chainId}:${safeAddress}` → times (ms) the user created txs in that Safe
  txCreations: Record<string, number[]>
  // `${chainId}:${safeAddress}` → hint id → times the loading tip was shown
  loadingTipShows: Record<string, Partial<Record<HintId, number>>>
  lastInlineShownAt: number | undefined
}

const EMPTY_STATE: HintsState = {
  hints: {},
  visits: {},
  txCreations: {},
  loadingTipShows: {},
  lastInlineShownAt: undefined,
}
const EMPTY_LIST: number[] = []

const NO_SIGNER = 'no-signer'

export const getSafeKey = (chainId: string, safeAddress: string): string => `${chainId}:${safeAddress.toLowerCase()}`

export const getScopeKey = ({ chainId, safeAddress, signerAddress }: HintScope): string =>
  `${getSafeKey(chainId, safeAddress)}:${signerAddress?.toLowerCase() || NO_SIGNER}`

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

// Tolerates missing or corrupted data: unknown shapes fall back to empty values
const parseState = (saved: unknown): HintsState => {
  if (!isRecord(saved)) return EMPTY_STATE

  return {
    hints: isRecord(saved.hints) ? (saved.hints as HintsState['hints']) : {},
    visits: isRecord(saved.visits) ? (saved.visits as HintsState['visits']) : {},
    txCreations: isRecord(saved.txCreations) ? (saved.txCreations as HintsState['txCreations']) : {},
    loadingTipShows: isRecord(saved.loadingTipShows) ? (saved.loadingTipShows as HintsState['loadingTipShows']) : {},
    lastInlineShownAt: typeof saved.lastInlineShownAt === 'number' ? saved.lastInlineShownAt : undefined,
  }
}

const persisted = localItem<HintsState>(HINTS_STORAGE_KEY)
const store = new ExternalStore<HintsState>(parseState(persisted.get()))

export const getHintsState = (): HintsState => store.getStore() ?? EMPTY_STATE

export const useHintsState = (): HintsState => store.useStore() ?? EMPTY_STATE

// Other tabs may have written since this module loaded, so base every write on the stored value.
// Falls back to memory when nothing is stored (e.g. localStorage is unavailable).
const readLatestState = (): HintsState => {
  const saved = persisted.get()
  return saved === null ? getHintsState() : parseState(saved)
}

const updateHintsState = (update: (state: HintsState) => HintsState): void => {
  const next = update(readLatestState())
  store.setStore(next)
  persisted.set(next)
}

// Keep the in-memory copy in sync with writes from other tabs
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (event: StorageEvent) => {
    if (event.key !== local.getPrefixedKey(HINTS_STORAGE_KEY)) return
    store.setStore(parseState(persisted.get()))
  })
}

/* Selectors (pure, take a state snapshot) */

// An expired snooze counts as no state, so the hint can show again
export const isHintStateActive = (hintState: HintState | undefined, now: number): hintState is HintState =>
  !!hintState && (hintState.status !== 'snoozed' || hintState.until > now)

export const selectHintState = (
  state: HintsState,
  scope: HintScope,
  hintId: HintId,
  now: number,
): HintState | undefined => {
  const hintState = state.hints[getScopeKey(scope)]?.[hintId]
  return isHintStateActive(hintState, now) ? hintState : undefined
}

const EMPTY_HINT_STATES: Partial<Record<HintId, HintState>> = {}

// All stored hint states of a scope, including expired snoozes
export const selectScopeHintStates = (state: HintsState, scope: HintScope): Partial<Record<HintId, HintState>> =>
  state.hints[getScopeKey(scope)] ?? EMPTY_HINT_STATES

export const selectVisitCount = (state: HintsState, chainId: string, safeAddress: string): number =>
  state.visits[getSafeKey(chainId, safeAddress)] ?? 0

export const selectTxCreatedAt = (state: HintsState, chainId: string, safeAddress: string): number[] =>
  state.txCreations[getSafeKey(chainId, safeAddress)] ?? EMPTY_LIST

const EMPTY_SHOW_COUNTS: Partial<Record<HintId, number>> = {}

export const selectLoadingTipShows = (
  state: HintsState,
  chainId: string,
  safeAddress: string,
): Partial<Record<HintId, number>> => state.loadingTipShows[getSafeKey(chainId, safeAddress)] ?? EMPTY_SHOW_COUNTS

export const selectLastInlineShownAt = (state: HintsState): number | undefined => state.lastInlineShownAt

/* Writers */

export const setHintState = (scope: HintScope, hintId: HintId, hintState: HintState): void => {
  const key = getScopeKey(scope)

  updateHintsState((state) => ({
    ...state,
    hints: { ...state.hints, [key]: { ...state.hints[key], [hintId]: hintState } },
  }))
}

export const recordSafeVisit = (chainId: string, safeAddress: string): void => {
  const key = getSafeKey(chainId, safeAddress)

  updateHintsState((state) => ({
    ...state,
    visits: { ...state.visits, [key]: (state.visits[key] ?? 0) + 1 },
  }))
}

export const recordTxCreation = (chainId: string, safeAddress: string, createdAt: number = Date.now()): void => {
  const key = getSafeKey(chainId, safeAddress)

  updateHintsState((state) => ({
    ...state,
    txCreations: {
      ...state.txCreations,
      [key]: [...(state.txCreations[key] ?? EMPTY_LIST), createdAt].slice(-MAX_TX_CREATIONS_PER_SAFE),
    },
  }))
}

/**
 * Call when a loading tip actually becomes visible. Counts per hint, per Safe and chain
 * (without an open Safe, e.g. on the Safe creation screen, per chain).
 */
export const recordLoadingTipShown = (chainId: string, safeAddress: string, hintId: HintId): void => {
  const key = getSafeKey(chainId, safeAddress)

  updateHintsState((state) => {
    const shows = state.loadingTipShows[key] ?? EMPTY_SHOW_COUNTS
    return {
      ...state,
      loadingTipShows: { ...state.loadingTipShows, [key]: { ...shows, [hintId]: (shows[hintId] ?? 0) + 1 } },
    }
  })
}

export const setLastInlineShownAt = (shownAt: number = Date.now()): void =>
  updateHintsState((state) => ({ ...state, lastInlineShownAt: shownAt }))

/* Hooks */

export const useTxCreatedAt = (chainId: string, safeAddress: string): number[] =>
  selectTxCreatedAt(useHintsState(), chainId, safeAddress)

/* Session counter: in memory only, resets on reload */

const sessionInlineCount = new ExternalStore<number>(0)

export const getSessionInlineCount = (): number => sessionInlineCount.getStore() ?? 0

export const incrementSessionInlineCount = (): void => sessionInlineCount.setStore((count = 0) => count + 1)

export const useSessionInlineCount = (): number => sessionInlineCount.useStore() ?? 0

/* Inline hints shown this session: in memory only, resets on reload */

const EMPTY_HINT_IDS: HintId[] = []

const sessionShownHintIds = new ExternalStore<HintId[]>(EMPTY_HINT_IDS)

export const getSessionShownHintIds = (): HintId[] => sessionShownHintIds.getStore() ?? EMPTY_HINT_IDS

export const useSessionShownHintIds = (): HintId[] => sessionShownHintIds.useStore() ?? EMPTY_HINT_IDS

/**
 * Call when an inline hint is actually rendered. Counts each hint once per session and
 * starts the inline cooldown. Repeated calls for the same hint are no-ops.
 */
export const recordInlineHintShown = (hintId: HintId, shownAt: number = Date.now()): void => {
  if (getSessionShownHintIds().includes(hintId)) return
  sessionShownHintIds.setStore([...getSessionShownHintIds(), hintId])
  incrementSessionInlineCount()
  setLastInlineShownAt(shownAt)
}

/* Safe visits: counted once per Safe per page load */

const sessionVisitedSafes = new Set<string>()

export const recordSessionSafeVisit = (chainId: string, safeAddress: string): void => {
  const key = getSafeKey(chainId, safeAddress)
  if (sessionVisitedSafes.has(key)) return
  sessionVisitedSafes.add(key)
  recordSafeVisit(chainId, safeAddress)
}

/* Reset (tests and the Phase 8 debug mode) */

export const resetHintsStorage = (): void => {
  store.setStore(EMPTY_STATE)
  persisted.remove()
  sessionInlineCount.setStore(0)
  sessionShownHintIds.setStore(EMPTY_HINT_IDS)
  sessionVisitedSafes.clear()
}
