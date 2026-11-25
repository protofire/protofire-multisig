import { act, render } from '@/tests/test-utils'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import * as useChains from '@/hooks/useChains'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { getStoreInstance, type RootState } from '@/store'
import { removeTx } from '@/store/batchSlice'
import { OperationType } from '@safe-global/types-kit'
import { TxModalContext } from '@/components/tx-flow'
import { ConfirmBatchFlow } from '@/components/tx-flow/flows'
import { privateSafeKey } from '@/features/private-queue/utils/safeKey'
import BatchSidebar from '../index'

jest.mock('@/hooks/useChainId', () => ({
  __esModule: true,
  default: () => '1',
  useUrlChainId: () => '1',
}))

const CHAIN_ID = '1'
const safe = extendedSafeInfoBuilder().with({ chainId: CHAIN_ID, deployed: true }).build()
const safeAddress = safe.address.value
const DRAFT_ID = 'draft-1'

const buildState = (mode: 'off' | 'links') =>
  ({
    safeInfo: { data: safe, loading: false, loaded: true },
    privateQueue: { modes: { [privateSafeKey(CHAIN_ID, safeAddress)]: mode }, txs: {} },
    batch: {
      [CHAIN_ID]: {
        [safeAddress]: [
          {
            id: DRAFT_ID,
            timestamp: 1,
            txData: { to: safeAddress, value: '1', data: '0x', operation: OperationType.Call },
          },
        ],
      },
    },
  }) as unknown as Partial<RootState>

const renderWithConfirmBatchFlow = (mode: 'off' | 'links') => {
  const setTxFlow = jest.fn()
  render(
    <TxModalContext.Provider
      value={{ txFlow: <ConfirmBatchFlow onSubmit={jest.fn()} />, setTxFlow, setFullWidth: jest.fn() }}
    >
      <BatchSidebar isOpen={false} onToggle={jest.fn()} />
    </TxModalContext.Provider>,
    { initialReduxState: buildState(mode) },
  )
  return setTxFlow
}

const clearBatch = () =>
  act(() => {
    getStoreInstance().dispatch(removeTx({ chainId: CHAIN_ID, safeAddress, id: DRAFT_ID }))
  })

describe('BatchSidebar', () => {
  beforeEach(() => {
    jest.spyOn(useChains, 'useHasFeature').mockImplementation((feature) => feature === FEATURES.PRIVATE_QUEUE)
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('closes the batch confirmation once the batch is emptied', () => {
    const setTxFlow = renderWithConfirmBatchFlow('off')
    expect(setTxFlow).not.toHaveBeenCalled()

    clearBatch()

    expect(setTxFlow).toHaveBeenCalledWith(undefined)
  })

  it('keeps the private batch confirmation open so its share link stays visible', () => {
    const setTxFlow = renderWithConfirmBatchFlow('links')
    expect(setTxFlow).not.toHaveBeenCalled()

    clearBatch()

    expect(setTxFlow).not.toHaveBeenCalled()
  })
})
