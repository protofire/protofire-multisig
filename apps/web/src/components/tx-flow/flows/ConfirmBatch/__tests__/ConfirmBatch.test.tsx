import type Safe from '@safe-global/protocol-kit'
import { EthSafeTransaction } from '@safe-global/protocol-kit'
import { OperationType } from '@safe-global/types-kit'
import { act, render } from '@/tests/test-utils'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import * as txSender from '@/services/tx/tx-sender'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import type { RootState } from '@/store'
import type { DraftBatchItem } from '@/store/batchSlice'
import ConfirmBatchFlow from '../index'

jest.mock('@/components/tx/ReviewTransactionV2', () => ({
  __esModule: true,
  default: () => null,
}))

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
jest.mock('@/hooks/useChainId', () => ({
  __esModule: true,
  default: () => '1',
  useUrlChainId: () => '1',
}))

const CHAIN_ID = '1'
const safe = extendedSafeInfoBuilder().with({ chainId: CHAIN_ID, deployed: true }).build()
const safeAddress = safe.address.value

const draft: DraftBatchItem = {
  id: 'draft-1',
  timestamp: 1,
  txData: { to: safeAddress, value: '1', data: '0x', operation: OperationType.Call },
}

const renderFlow = async (items: DraftBatchItem[]) => {
  render(<ConfirmBatchFlow onSubmit={jest.fn()} />, {
    initialReduxState: {
      safeInfo: { data: safe, loading: false, loaded: true },
      batch: { [CHAIN_ID]: { [safeAddress]: items } },
    } as unknown as Partial<RootState>,
  })
  await act(() => Promise.resolve())
}

describe('ConfirmBatchFlow', () => {
  let createSpy: jest.SpyInstance

  beforeEach(() => {
    setSafeSDK({} as unknown as Safe)
    createSpy = jest.spyOn(txSender, 'createMultiSendCallOnlyTx').mockResolvedValue(
      new EthSafeTransaction({
        ...draft.txData,
        safeTxGas: '0',
        baseGas: '0',
        gasPrice: '0',
        gasToken: ZERO_ADDRESS,
        refundReceiver: ZERO_ADDRESS,
        nonce: 0,
      }),
    )
  })

  afterEach(() => {
    jest.restoreAllMocks()
    setSafeSDK(undefined)
  })

  it('builds the batch transaction from the drafts', async () => {
    await renderFlow([draft])

    expect(createSpy).toHaveBeenCalledWith([draft.txData])
  })

  it('does not build a transaction for an empty batch', async () => {
    await renderFlow([])

    expect(createSpy).not.toHaveBeenCalled()
  })
})
