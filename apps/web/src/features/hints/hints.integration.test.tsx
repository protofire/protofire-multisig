/**
 * End-to-end checks of the hint system: real selection, fatigue rules, storage and components.
 * Only the chain, Safe, wallet and proposers data are mocked. Mirrors the manual QA checklist.
 */
import type { ReactElement } from 'react'
import { faker } from '@faker-js/faker'
import type { TransactionDetails, TransactionQueuedItem } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { SettingsInfoType, TransactionInfoType, TransferDirection } from '@safe-global/store/gateway/types'
import { useDelegatesGetDelegatesV2Query } from '@safe-global/store/gateway/AUTO_GENERATED/delegates'
import { useTransactionsGetTransactionByIdV1Query } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { act, fakerChecksummedAddress, fireEvent, render, screen } from '@/tests/test-utils'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import { executionInfoBuilder, safeTxSummaryBuilder } from '@/tests/builders/safeTx'
import { chainBuilder } from '@/tests/builders/chains'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { AppRoutes } from '@/config/routes'
import { TxModalContext, type TxModalContextType } from '@/components/tx-flow'
import useChainId from '@/hooks/useChainId'
import { useCurrentChain, useHasFeature } from '@/hooks/useChains'
import useSafeInfo from '@/hooks/useSafeInfo'
import { useIsRecoveryLoaded, useRecovery } from '@/features/recovery'
import useWallet, { useSigner } from '@/hooks/wallets/useWallet'
import type { AddressBookState } from '@/store/addressBookSlice'
import {
  HINT_SNOOZE_MS,
  LOADING_TIP_DELAY_MS,
  LOADING_TIP_MIN_DISPLAY_MS,
  MAX_LOADING_TIP_SHOWS,
  NO_HINTS_FIRST_SAFE_VISITS,
} from './constants'
import { HINTS_STORAGE_KEY, recordSafeVisit, recordTxCreation, resetHintsStorage } from './services/hintStorage'
import LoadingTipSlot from './components/LoadingTipSlot'
import QueueTxHint from './components/QueueTxHint'
import { HintPlacement } from './types'

jest.mock('@/hooks/useChainId', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/hooks/useChains', () => ({
  ...jest.requireActual('@/hooks/useChains'),
  useCurrentChain: jest.fn(),
  useHasFeature: jest.fn(),
}))
jest.mock('@/hooks/useSafeInfo', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/features/recovery', () => ({
  ...jest.requireActual('@/features/recovery'),
  useRecovery: jest.fn(),
  useIsRecoveryLoaded: jest.fn(),
}))
jest.mock('@/hooks/wallets/useWallet', () => ({ __esModule: true, default: jest.fn(), useSigner: jest.fn() }))
jest.mock('@safe-global/store/gateway/AUTO_GENERATED/delegates', () => ({
  ...jest.requireActual('@safe-global/store/gateway/AUTO_GENERATED/delegates'),
  useDelegatesGetDelegatesV2Query: jest.fn(),
}))
jest.mock('@safe-global/store/gateway/AUTO_GENERATED/transactions', () => ({
  ...jest.requireActual('@safe-global/store/gateway/AUTO_GENERATED/transactions'),
  useTransactionsGetTransactionByIdV1Query: jest.fn(),
}))

const CHAIN_ID = '1'
const NOW = 1_700_000_000_000
const SIGNER = faker.finance.ethereumAddress()

const safe = extendedSafeInfoBuilder()
  .with({ chainId: CHAIN_ID, threshold: 2 })
  .with({ owners: Array.from({ length: 3 }, () => ({ value: faker.finance.ethereumAddress() })) })
  .build()
const SAFE_ADDRESS = safe.address.value

const queuedItem = (id: string, submitted: number): TransactionQueuedItem => ({
  type: 'TRANSACTION',
  conflictType: 'None',
  transaction: safeTxSummaryBuilder()
    .with({
      id,
      txStatus: submitted < 2 ? 'AWAITING_CONFIRMATIONS' : 'AWAITING_EXECUTION',
      executionInfo: executionInfoBuilder()
        .with({ confirmationsSubmitted: submitted, confirmationsRequired: 2 })
        .build(),
    })
    .build(),
})

const QUEUE = [queuedItem('ready', 2), queuedItem('awaiting', 1)]

const mockChainFlags = (features: FEATURES[]) => {
  ;(useCurrentChain as jest.Mock).mockReturnValue(chainBuilder().with({ chainId: CHAIN_ID, features }).build())
  ;(useHasFeature as jest.Mock).mockImplementation((feature: FEATURES) => features.includes(feature))
}

const txModalContext = (txFlow?: ReactElement): TxModalContextType => ({
  txFlow,
  setTxFlow: jest.fn(),
  setFullWidth: jest.fn(),
})

// A non-empty address book, so the address book hint stays out of the way unless a test empties it
const ADDRESS_BOOK: AddressBookState = { [CHAIN_ID]: { [fakerChecksummedAddress()]: 'Alice' } }

const renderQueue = ({
  txFlow,
  addressBook = ADDRESS_BOOK,
}: { txFlow?: ReactElement; addressBook?: AddressBookState } = {}) =>
  render(
    <TxModalContext.Provider value={txModalContext(txFlow)}>
      {QUEUE.map(({ transaction }) => (
        <QueueTxHint key={transaction.id} txId={transaction.id} />
      ))}
    </TxModalContext.Provider>,
    {
      routerProps: { pathname: AppRoutes.transactions.queue, query: { safe: `eth:${SAFE_ADDRESS}` } },
      initialReduxState: { txQueue: { data: { results: QUEUE }, loaded: true, loading: false }, addressBook },
    },
  )

const queryHint = () => screen.queryByTestId('inline-hint')

const getPersisted = (): string => window.localStorage.getItem(`SAFE_v2__${HINTS_STORAGE_KEY}`) ?? ''

const visitSafe = (times: number) =>
  act(() => Array.from({ length: times }).forEach(() => recordSafeVisit(CHAIN_ID, SAFE_ADDRESS)))

describe('feature hints (QA checklist)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Date, 'now').mockReturnValue(NOW)
    window.localStorage.clear()
    act(() => resetHintsStorage())
    ;(useChainId as jest.Mock).mockReturnValue(CHAIN_ID)
    ;(useSafeInfo as jest.Mock).mockReturnValue({ safe, safeAddress: SAFE_ADDRESS, safeLoaded: true })
    ;(useSigner as jest.Mock).mockReturnValue({ address: SIGNER })
    ;(useWallet as jest.Mock).mockReturnValue({ address: SIGNER })
    ;(useDelegatesGetDelegatesV2Query as jest.Mock).mockReturnValue({ data: { results: [] } })
    ;(useTransactionsGetTransactionByIdV1Query as jest.Mock).mockReturnValue({ currentData: undefined })
    ;(useRecovery as jest.Mock).mockReturnValue([undefined, undefined, false])
    ;(useIsRecoveryLoaded as jest.Mock).mockReturnValue(false)
    mockChainFlags([FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS])
    visitSafe(NO_HINTS_FIRST_SAFE_VISITS + 1)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('shows the proposers hint in the queue when everything is enabled', () => {
    renderQueue()

    expect(queryHint()).toHaveTextContent('Let others propose transactions')
  })

  describe('flag off → nothing shows', () => {
    beforeEach(() => {
      mockChainFlags([FEATURES.PROPOSERS])
      act(() => {
        recordTxCreation(CHAIN_ID, SAFE_ADDRESS, NOW - 1000)
        recordTxCreation(CHAIN_ID, SAFE_ADDRESS, NOW)
      })
    })

    it('shows no inline hint in the queue', () => {
      renderQueue()

      expect(queryHint()).not.toBeInTheDocument()
    })

    it('shows no loading tip, however long loading takes', () => {
      jest.useFakeTimers({ now: NOW })
      render(<LoadingTipSlot placement={HintPlacement.SAFE_CREATION_LOADING} isLoading hasUserActed />)

      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS * 10))

      expect(screen.queryByTestId('loading-tip')).not.toBeInTheDocument()
      jest.useRealTimers()
    })
  })

  describe('feature flag off → its hint is hidden', () => {
    beforeEach(() => mockChainFlags([FEATURES.FEATURE_HINTS]))

    it('hides the proposers hint when PROPOSERS is off', () => {
      renderQueue()

      expect(queryHint()).not.toBeInTheDocument()
    })

    it('still shows hints that are not chain-specific', () => {
      act(() => {
        recordTxCreation(CHAIN_ID, SAFE_ADDRESS, NOW - 1000)
        recordTxCreation(CHAIN_ID, SAFE_ADDRESS, NOW)
      })

      renderQueue()

      expect(queryHint()).toHaveTextContent('Batch your transactions')
    })

    it('shows the address book hint when the local address book is empty', () => {
      renderQueue({ addressBook: {} })

      expect(queryHint()).toHaveTextContent('Name the addresses you use')
      expect(screen.getByRole('link', { name: 'Open address book' })).toBeInTheDocument()
    })
  })

  describe('dismiss, snooze and done persist', () => {
    it('"Don\'t show again" hides the hint for good', () => {
      const { unmount } = renderQueue()

      fireEvent.click(screen.getByRole('button', { name: "Don't show again" }))

      expect(queryHint()).not.toBeInTheDocument()
      expect(getPersisted()).toContain('"proposers":{"status":"dismissed"}')

      unmount()
      jest.spyOn(Date, 'now').mockReturnValue(NOW + 365 * HINT_SNOOZE_MS)
      renderQueue()

      expect(queryHint()).not.toBeInTheDocument()
    })

    it('"Remind me later" hides the hint until the snooze ends', () => {
      const { unmount } = renderQueue()

      fireEvent.click(screen.getByRole('button', { name: 'Remind me later' }))

      expect(queryHint()).not.toBeInTheDocument()
      expect(getPersisted()).toContain(`"proposers":{"status":"snoozed","until":${NOW + HINT_SNOOZE_MS}}`)

      unmount()
      jest.spyOn(Date, 'now').mockReturnValue(NOW + HINT_SNOOZE_MS - 1)
      const second = renderQueue()
      expect(queryHint()).not.toBeInTheDocument()

      second.unmount()
      jest.spyOn(Date, 'now').mockReturnValue(NOW + HINT_SNOOZE_MS)
      renderQueue()
      expect(queryHint()).toBeInTheDocument()
    })

    it('clicking the CTA marks the hint as done', () => {
      const { unmount } = renderQueue()

      fireEvent.click(screen.getByRole('link', { name: 'Add a proposer' }))

      expect(queryHint()).not.toBeInTheDocument()
      expect(getPersisted()).toContain('"proposers":{"status":"done"}')

      unmount()
      renderQueue()

      expect(queryHint()).not.toBeInTheDocument()
    })
  })

  it('shows no hints while a signing, confirm or review step is open', () => {
    renderQueue({ txFlow: <div>Confirm transaction</div> })

    expect(queryHint()).not.toBeInTheDocument()
  })

  describe('loading tips', () => {
    beforeEach(() => jest.useFakeTimers({ now: NOW }))
    afterEach(() => jest.useRealTimers())

    const renderTip = (isLoading: boolean) =>
      render(<LoadingTipSlot placement={HintPlacement.SAFE_CREATION_LOADING} isLoading={isLoading} hasUserActed />)

    it('fast loads show no tip', () => {
      const { rerender } = renderTip(true)

      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS - 1))
      rerender(<LoadingTipSlot placement={HintPlacement.SAFE_CREATION_LOADING} isLoading={false} hasUserActed />)
      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS * 10))

      expect(screen.queryByTestId('loading-tip')).not.toBeInTheDocument()
    })

    it('slow loads show the tip', () => {
      renderTip(true)

      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))

      expect(screen.getByTestId('loading-tip')).toHaveTextContent('While you wait')
    })

    describe('execution screen rotation', () => {
      const getTipText = () => screen.getByTestId('loading-tip').textContent

      // One slow execution: the tip appears, then the waiting screen closes
      const runExecution = (): string | null => {
        const { unmount } = render(
          <LoadingTipSlot placement={HintPlacement.TX_EXECUTION_LOADING} isLoading hasUserActed />,
        )
        act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))
        const shown = getTipText()
        act(() => jest.advanceTimersByTime(LOADING_TIP_MIN_DISPLAY_MS))
        // The tip that recorded its last allowed show stays on screen
        expect(getTipText()).toBe(shown)
        unmount()
        return shown
      }

      it(`rotates to the next tip after ${MAX_LOADING_TIP_SHOWS} shows`, () => {
        const shown = Array.from({ length: MAX_LOADING_TIP_SHOWS + 1 }, runExecution)

        expect(shown.slice(0, MAX_LOADING_TIP_SHOWS)).toEqual(
          Array(MAX_LOADING_TIP_SHOWS).fill(expect.stringContaining('Let teammates propose transactions')),
        )
        expect(shown[MAX_LOADING_TIP_SHOWS]).toContain('Execute several at once')
      })

      it('shows no tip once every eligible tip reached the cap', () => {
        Array.from({ length: MAX_LOADING_TIP_SHOWS * 2 }).forEach(runExecution)

        render(<LoadingTipSlot placement={HintPlacement.TX_EXECUTION_LOADING} isLoading hasUserActed />)
        act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS * 10))

        expect(screen.queryByTestId('loading-tip')).not.toBeInTheDocument()
      })

      it('does not count shows against the inline hints', () => {
        Array.from({ length: MAX_LOADING_TIP_SHOWS }).forEach(runExecution)
        renderQueue()

        expect(queryHint()).toHaveTextContent('Let others propose transactions')
      })
    })

    describe('execution screen tips that depend on the executed tx', () => {
      const TX_ID = 'multisig_0x123'
      const RECIPIENT = faker.finance.ethereumAddress()

      const transferOut = {
        txInfo: {
          type: TransactionInfoType.TRANSFER,
          direction: TransferDirection.OUTGOING,
          sender: { value: SAFE_ADDRESS },
          recipient: { value: RECIPIENT },
          transferInfo: { type: 'NATIVE_COIN', value: '1' },
        },
      } as unknown as TransactionDetails

      const addOwner = {
        txInfo: { type: TransactionInfoType.SETTINGS_CHANGE, settingsInfo: { type: SettingsInfoType.ADD_OWNER } },
      } as unknown as TransactionDetails

      const slot = <LoadingTipSlot placement={HintPlacement.TX_EXECUTION_LOADING} txId={TX_ID} isLoading hasUserActed />
      const mockTxDetails = (txDetails?: TransactionDetails) =>
        (useTransactionsGetTransactionByIdV1Query as jest.Mock).mockReturnValue({ currentData: txDetails })
      const getTip = () => screen.getByTestId('loading-tip')

      beforeEach(() => mockTxDetails(undefined))

      it('reads the details of the executed tx from the cache without forcing a refetch', () => {
        render(slot)

        expect(useTransactionsGetTransactionByIdV1Query).toHaveBeenCalledWith(
          { chainId: CHAIN_ID, id: TX_ID },
          { skip: false },
        )
      })

      it('shows a tx-aware tip when the details arrive before the tip appears', () => {
        const { rerender } = render(slot)
        act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS - 1))

        mockTxDetails(transferOut)
        rerender(slot)
        act(() => jest.advanceTimersByTime(1))

        expect(getTip()).toHaveTextContent('Save this recipient')
      })

      it('does not change the visible tip when the details arrive later', () => {
        const { rerender } = render(slot)
        act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))
        expect(getTip()).toHaveTextContent('Let teammates propose transactions')

        mockTxDetails(transferOut)
        rerender(slot)
        act(() => jest.advanceTimersByTime(LOADING_TIP_MIN_DISPLAY_MS))

        expect(getTip()).toHaveTextContent('Let teammates propose transactions')
      })

      it('skips the address book tip when the recipient is already saved', () => {
        mockTxDetails(transferOut)
        render(slot, {
          initialReduxState: { addressBook: { [CHAIN_ID]: { [checksumAddress(RECIPIENT)]: 'Bob' } } },
        })
        act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))

        expect(getTip()).toHaveTextContent('Let teammates propose transactions')
      })

      describe('recovery tip after a signer change', () => {
        beforeEach(() => {
          mockTxDetails(addOwner)
          ;(useIsRecoveryLoaded as jest.Mock).mockReturnValue(true)
          ;(useRecovery as jest.Mock).mockReturnValue([[], undefined, false])
        })

        it('shows the recovery tip when the Safe has no recovery', () => {
          mockChainFlags([FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS, FEATURES.RECOVERY])
          render(slot)
          act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))

          expect(getTip()).toHaveTextContent('Plan for lost signer keys')
        })

        it('hides the recovery tip when RECOVERY is off', () => {
          render(slot)
          act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))

          expect(getTip()).toHaveTextContent('Let teammates propose transactions')
        })

        it('hides the recovery tip until recovery has loaded', () => {
          mockChainFlags([FEATURES.FEATURE_HINTS, FEATURES.PROPOSERS, FEATURES.RECOVERY])
          ;(useIsRecoveryLoaded as jest.Mock).mockReturnValue(false)
          render(slot)
          act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))

          expect(getTip()).toHaveTextContent('Let teammates propose transactions')
        })
      })
    })
  })
})
