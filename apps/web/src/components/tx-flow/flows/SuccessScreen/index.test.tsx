import { faker } from '@faker-js/faker'
import { act, render } from '@/tests/test-utils'
import { TxEvent, txDispatch } from '@/services/tx/txEvents'
import { HintPlacement } from '@/features/hints'
import { PendingStatus, PendingTxType, type PendingTx } from '@/store/pendingTxsSlice'
import SuccessScreen from '.'

const mockSlotProps = jest.fn()

jest.mock('@/features/__core__', () => ({
  ...jest.requireActual('@/features/__core__'),
  useLoadFeature: () => ({
    LoadingTipSlot: (props: Record<string, unknown>) => {
      mockSlotProps(props)
      return null
    },
    SpeedUpMonitor: () => null,
  }),
}))

jest.mock('@/hooks/useTxDetails', () => ({ __esModule: true, default: () => [undefined] }))
jest.mock('@/hooks/usePredictSafeAddressFromTxDetails', () => ({
  usePredictSafeAddressFromTxDetails: () => [undefined],
}))

const TX_ID = 'multisig_0x123'
const SAFE_ADDRESS = faker.finance.ethereumAddress()

const common = { chainId: '1', safeAddress: SAFE_ADDRESS, nonce: 1 }

const PENDING_TXS: Partial<Record<PendingStatus, PendingTx>> = {
  [PendingStatus.SUBMITTING]: { ...common, status: PendingStatus.SUBMITTING },
  [PendingStatus.PROCESSING]: {
    ...common,
    status: PendingStatus.PROCESSING,
    txType: PendingTxType.SAFE_TX,
    txHash: '0x2',
    submittedAt: 0,
    signerNonce: 0,
    signerAddress: SAFE_ADDRESS,
  },
  [PendingStatus.RELAYING]: { ...common, status: PendingStatus.RELAYING, taskId: '0x1' },
  [PendingStatus.INDEXING]: { ...common, status: PendingStatus.INDEXING },
}

const renderScreen = (pendingTx?: PendingTx) =>
  render(<SuccessScreen txId={TX_ID} />, {
    initialReduxState: { pendingTxs: pendingTx ? { [TX_ID]: pendingTx } : {} },
  })

const lastSlotProps = () => mockSlotProps.mock.lastCall?.[0]

describe('SuccessScreen loading tip', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('places the tx execution loading tip after the user acted', () => {
    renderScreen(PENDING_TXS[PendingStatus.INDEXING])

    expect(lastSlotProps()).toMatchObject({ placement: HintPlacement.TX_EXECUTION_LOADING, hasUserActed: true })
  })

  it('passes the executed txId so tips can depend on the tx', () => {
    renderScreen(PENDING_TXS[PendingStatus.PROCESSING])

    expect(lastSlotProps()).toMatchObject({ txId: TX_ID })
  })

  it('passes no txId for a module tx that has only a hash', () => {
    render(<SuccessScreen txHash="0xabc" />)

    expect(lastSlotProps()?.txId).toBeUndefined()
  })

  it.each([PendingStatus.PROCESSING, PendingStatus.RELAYING, PendingStatus.INDEXING])(
    'is loading while the tx is %s',
    (status) => {
      renderScreen(PENDING_TXS[status])

      expect(lastSlotProps()).toMatchObject({ isLoading: true })
    },
  )

  it('is loading while a module tx is being indexed', () => {
    render(<SuccessScreen txHash="0xabc" />)

    expect(lastSlotProps()).toMatchObject({ isLoading: true })
  })

  it('is not loading in other pending states', () => {
    renderScreen(PENDING_TXS[PendingStatus.SUBMITTING])

    expect(lastSlotProps()).toMatchObject({ isLoading: false })
  })

  it('is not loading once the tx is done', () => {
    renderScreen()

    expect(lastSlotProps()).toMatchObject({ isLoading: false })
  })

  it('stops loading when the tx fails', () => {
    renderScreen(PENDING_TXS[PendingStatus.INDEXING])
    expect(lastSlotProps()).toMatchObject({ isLoading: true })

    act(() => txDispatch(TxEvent.FAILED, { txId: TX_ID, ...common, error: new Error('Failed') }))

    expect(lastSlotProps()).toMatchObject({ isLoading: false })
  })
})
