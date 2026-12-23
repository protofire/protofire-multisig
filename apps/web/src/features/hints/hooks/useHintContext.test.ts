import { act, fakerChecksummedAddress, renderHook } from '@/tests/test-utils'
import { faker } from '@faker-js/faker'
import useChainId from '@/hooks/useChainId'
import { useCurrentChain } from '@/hooks/useChains'
import useSafeInfo from '@/hooks/useSafeInfo'
import useWallet, { useSigner } from '@/hooks/wallets/useWallet'
import { chainBuilder } from '@/tests/builders/chains'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { useDelegatesGetDelegatesV2Query } from '@safe-global/store/gateway/AUTO_GENERATED/delegates'
import { defaultSafeInfo } from '@safe-global/store/slices/SafeInfo/utils'
import { FEATURES } from '@safe-global/utils/utils/chains'
import type { AddressBookState } from '@/store/addressBookSlice'
import {
  useIsRecoveryLoaded,
  useRecovery,
  useRecoveryDelayModifiersError,
  useRecoveryUnavailable,
  type RecoveryState,
  type RecoveryStateItem,
} from '@/features/recovery'
import {
  recordInlineHintShown,
  recordLoadingTipShown,
  recordSafeVisit,
  recordTxCreation,
  resetHintsStorage,
  setHintState,
} from '../services/hintStorage'
import { useHintContext } from './useHintContext'
import { useIsHintsEnabled } from './useIsHintsEnabled'

jest.mock('@/hooks/useChainId', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/hooks/useChains', () => ({ useCurrentChain: jest.fn() }))
jest.mock('@/hooks/useSafeInfo', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/hooks/wallets/useWallet', () => ({ __esModule: true, default: jest.fn(), useSigner: jest.fn() }))
jest.mock('@safe-global/store/gateway/AUTO_GENERATED/delegates', () => ({ useDelegatesGetDelegatesV2Query: jest.fn() }))
jest.mock('./useIsHintsEnabled', () => ({ useIsHintsEnabled: jest.fn() }))
jest.mock('@/features/recovery', () => ({
  useRecovery: jest.fn(),
  useIsRecoveryLoaded: jest.fn(),
  useRecoveryUnavailable: jest.fn(),
  useRecoveryDelayModifiersError: jest.fn(),
}))

const CHAIN_ID = '1'
const NOW = 1_700_000_000_000

const mockSafe = (threshold: number, ownersCount: number) => {
  const safe = extendedSafeInfoBuilder()
    .with({ chainId: CHAIN_ID, threshold })
    .with({ owners: Array.from({ length: ownersCount }, () => ({ value: faker.finance.ethereumAddress() })) })
    .build()
  ;(useSafeInfo as jest.Mock).mockReturnValue({ safe, safeAddress: safe.address.value, safeLoaded: true })
  return safe
}

const mockNoSafe = () =>
  (useSafeInfo as jest.Mock).mockReturnValue({ safe: defaultSafeInfo, safeAddress: '', safeLoaded: false })

const mockChainFeatures = (features: string[] | undefined) =>
  (useCurrentChain as jest.Mock).mockReturnValue(
    features ? chainBuilder().with({ chainId: CHAIN_ID, features }).build() : undefined,
  )

const mockProposers = (count: number | undefined) =>
  (useDelegatesGetDelegatesV2Query as jest.Mock).mockReturnValue({
    data: count === undefined ? undefined : { results: Array.from({ length: count }, () => ({})) },
  })

const mockRecovery = ({
  recovery,
  isLoaded = true,
  isUnavailable = false,
  delayModifiersError,
}: {
  recovery?: RecoveryState
  isLoaded?: boolean
  isUnavailable?: boolean
  delayModifiersError?: Error
}) => {
  ;(useRecovery as jest.Mock).mockReturnValue([recovery, undefined, false])
  ;(useIsRecoveryLoaded as jest.Mock).mockReturnValue(isLoaded)
  ;(useRecoveryUnavailable as jest.Mock).mockReturnValue(isUnavailable)
  ;(useRecoveryDelayModifiersError as jest.Mock).mockReturnValue(delayModifiersError)
}

const run = (addressBook: AddressBookState = {}) =>
  renderHook(() => useHintContext(), { initialReduxState: { addressBook } }).result.current

const getQueryOptions = () => (useDelegatesGetDelegatesV2Query as jest.Mock).mock.calls.at(-1)?.[1]

describe('useHintContext', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Date, 'now').mockReturnValue(NOW)
    act(() => resetHintsStorage())
    ;(useChainId as jest.Mock).mockReturnValue(CHAIN_ID)
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(true)
    ;(useSigner as jest.Mock).mockReturnValue(null)
    ;(useWallet as jest.Mock).mockReturnValue(null)
    mockChainFeatures([FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS])
    mockProposers(0)
    mockRecovery({ isLoaded: false })
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('collects chain, Safe and proposers data', () => {
    mockSafe(2, 3)
    mockProposers(2)

    expect(run()).toEqual({
      chainId: CHAIN_ID,
      enabledFeatures: [FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS],
      threshold: 2,
      ownersCount: 3,
      proposersCount: 2,
      signerAddress: undefined,
      txCreatedAt: [],
      addressBookCount: 0,
      isRecoveryLoaded: false,
      isRecoveryUnavailable: false,
      recoveryModulesCount: undefined,
      hintStates: {},
      loadingTipShows: {},
      visitCount: 0,
      lastInlineShownAt: undefined,
      sessionInlineCount: 0,
      sessionShownHintIds: [],
      now: NOW,
    })
  })

  it('keeps only known feature flags', () => {
    mockSafe(1, 1)
    mockChainFeatures([FEATURES.FEATURE_HINTS, 'SOME_UNKNOWN_FLAG'])

    expect(run().enabledFeatures).toEqual([FEATURES.FEATURE_HINTS])
  })

  it('has no enabled features while the chain config is loading', () => {
    mockSafe(1, 1)
    mockChainFeatures(undefined)

    expect(run().enabledFeatures).toEqual([])
  })

  it('prefers the active signer over the connected wallet', () => {
    mockSafe(1, 1)
    const signerAddress = faker.finance.ethereumAddress()
    const walletAddress = faker.finance.ethereumAddress()
    ;(useWallet as jest.Mock).mockReturnValue({ address: walletAddress })

    expect(run().signerAddress).toBe(walletAddress)
    ;(useSigner as jest.Mock).mockReturnValue({ address: signerAddress })
    expect(run().signerAddress).toBe(signerAddress)
  })

  it('includes locally tracked tx creations for the current Safe', () => {
    const safe = mockSafe(2, 3)
    act(() => {
      recordTxCreation(CHAIN_ID, safe.address.value, NOW - 1000)
      recordTxCreation(CHAIN_ID, faker.finance.ethereumAddress(), NOW)
    })

    expect(run().txCreatedAt).toEqual([NOW - 1000])
  })

  it('counts the contacts in the local address book of the current chain', () => {
    mockSafe(2, 3)
    const addressBook: AddressBookState = {
      [CHAIN_ID]: { [fakerChecksummedAddress()]: 'Alice', [fakerChecksummedAddress()]: 'Bob' },
      '5': { [fakerChecksummedAddress()]: 'Carol' },
    }

    expect(run(addressBook).addressBookCount).toBe(2)
    expect(run({ '5': addressBook['5'] }).addressBookCount).toBe(0)
  })

  describe('recovery', () => {
    beforeEach(() => mockSafe(2, 3))

    it('counts the recovery modules once recovery has loaded', () => {
      mockRecovery({ recovery: [{} as RecoveryStateItem, {} as RecoveryStateItem] })

      expect(run()).toMatchObject({ isRecoveryLoaded: true, isRecoveryUnavailable: false, recoveryModulesCount: 2 })
    })

    it('reports no recovery modules for a Safe without recovery', () => {
      mockRecovery({ recovery: [] })

      expect(run()).toMatchObject({ isRecoveryLoaded: true, recoveryModulesCount: 0 })
    })

    it('reports recovery as not loaded until the recovery store is filled', () => {
      mockRecovery({ isLoaded: false })

      expect(run()).toMatchObject({ isRecoveryLoaded: false, recoveryModulesCount: undefined })
    })

    it('reports recovery as unavailable while it loads or after it failed', () => {
      mockRecovery({ isUnavailable: true })

      expect(run().isRecoveryUnavailable).toBe(true)
    })

    it('reports recovery as unavailable when finding the Delay Modifiers failed', () => {
      mockRecovery({ recovery: [], delayModifiersError: new Error('RPC error') })

      expect(run().isRecoveryUnavailable).toBe(true)
    })
  })

  describe('fatigue state', () => {
    it('includes the hint states of the current signer in the current Safe', () => {
      const safe = mockSafe(2, 3)
      const signerAddress = faker.finance.ethereumAddress()
      ;(useSigner as jest.Mock).mockReturnValue({ address: signerAddress })
      act(() => {
        setHintState({ chainId: CHAIN_ID, safeAddress: safe.address.value, signerAddress }, 'proposers', {
          status: 'dismissed',
        })
        setHintState(
          { chainId: CHAIN_ID, safeAddress: safe.address.value, signerAddress: faker.finance.ethereumAddress() },
          'batching',
          { status: 'done' },
        )
      })

      expect(run().hintStates).toEqual({ proposers: { status: 'dismissed' } })
    })

    it('includes the visit count of the current Safe', () => {
      const safe = mockSafe(2, 3)
      act(() => {
        recordSafeVisit(CHAIN_ID, safe.address.value)
        recordSafeVisit(CHAIN_ID, safe.address.value)
        recordSafeVisit(CHAIN_ID, faker.finance.ethereumAddress())
      })

      expect(run().visitCount).toBe(2)
    })

    it('includes the loading tip shows of the current Safe', () => {
      const safe = mockSafe(2, 3)
      act(() => {
        recordLoadingTipShown(CHAIN_ID, safe.address.value, 'exec-batching')
        recordLoadingTipShown(CHAIN_ID, safe.address.value, 'exec-batching')
        recordLoadingTipShown(CHAIN_ID, faker.finance.ethereumAddress(), 'exec-proposers')
      })

      expect(run().loadingTipShows).toEqual({ 'exec-batching': 2 })
    })

    it('has no visit count without an open Safe', () => {
      mockNoSafe()

      expect(run().visitCount).toBeUndefined()
    })

    it('includes the last inline hint time and the session counters', () => {
      mockSafe(2, 3)
      act(() => recordInlineHintShown('batching', NOW - 1000))

      expect(run()).toMatchObject({
        lastInlineShownAt: NOW - 1000,
        sessionInlineCount: 1,
        sessionShownHintIds: ['batching'],
      })
    })

    it('updates when the stored state changes', () => {
      const safe = mockSafe(2, 3)
      const { result } = renderHook(() => useHintContext())

      act(() =>
        setHintState({ chainId: CHAIN_ID, safeAddress: safe.address.value, signerAddress: undefined }, 'proposers', {
          status: 'done',
        }),
      )

      expect(result.current.hintStates).toEqual({ proposers: { status: 'done' } })
    })
  })

  describe('proposers', () => {
    it('fetches proposers for the current Safe', () => {
      const safe = mockSafe(2, 3)
      run()

      expect(useDelegatesGetDelegatesV2Query).toHaveBeenLastCalledWith(
        { chainId: CHAIN_ID, safe: safe.address.value },
        { skip: false },
      )
    })

    it('reports undefined while proposers are loading', () => {
      mockSafe(2, 3)
      mockProposers(undefined)

      expect(run().proposersCount).toBeUndefined()
    })

    it.each([
      ['hints are disabled', () => (useIsHintsEnabled as jest.Mock).mockReturnValue(false)],
      ['hints are loading', () => (useIsHintsEnabled as jest.Mock).mockReturnValue(undefined)],
      ['the PROPOSERS flag is off', () => mockChainFeatures([FEATURES.FEATURE_HINTS])],
    ])('skips the request when %s', (_, arrange) => {
      mockSafe(2, 3)
      arrange()

      const ctx = run()

      expect(getQueryOptions()).toEqual({ skip: true })
      expect(ctx.proposersCount).toBeUndefined()
    })
  })

  it('works without a loaded Safe (e.g. on the Safe creation screen)', () => {
    mockNoSafe()

    const ctx = run()

    expect(ctx).toMatchObject({
      chainId: CHAIN_ID,
      threshold: 0,
      ownersCount: 0,
      proposersCount: undefined,
      txCreatedAt: [],
    })
    expect(getQueryOptions()).toEqual({ skip: true })
  })
})
