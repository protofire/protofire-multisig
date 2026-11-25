import { useState, type ReactElement } from 'react'
import { JsonRpcProvider, Wallet, type Eip1193Provider } from 'ethers'
import type Safe from '@safe-global/protocol-kit'
import { EthSafeTransaction, type MultiSendCallOnlyContractImplementationType } from '@safe-global/protocol-kit'
import { calculateSafeTransactionHash } from '@safe-global/protocol-kit/dist/src/utils'
import type { SafeTransaction, SafeTransactionData } from '@safe-global/types-kit'
import { act, cleanup, configure, fireEvent, render, screen, waitFor, within } from '@/tests/test-utils'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { chainBuilder } from '@/tests/builders/chains'
import { server } from '@/tests/server'
import useIntervalCounter from '@/hooks/useIntervalCounter'
import * as useChains from '@/hooks/useChains'
import { FEATURES } from '@safe-global/utils/utils/chains'
import * as wallets from '@/utils/wallets'
import * as txSender from '@/services/tx/tx-sender'
import * as safeContracts from '@/services/contracts/safeContracts'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import { setWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { getStoreInstance, type RootState } from '@/store'
import { txQueueSlice } from '@/store/txQueueSlice'
import { cgwApi, type QueuedItemPage } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { http, HttpResponse } from 'msw'
import { GATEWAY_URL } from '@/config/gateway'
import { WalletContext, type WalletContextType } from '@/components/common/WalletProvider'
import { privateSafeKey } from '../../../utils/safeKey'
import { removePrivateTx, selectPrivateTx, upsertPrivateTx } from '../../../store'
import { createSafeRpcHandler, type MockSafeChainState } from '../../../testing/safeRpc'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../../testing/signedPayload'
import type { PrivateTxRecord } from '../../../types'
import PrivateQueueSection from '../index'

// on-chain reads go through MSW, which is slow when many suites run in parallel
configure({ asyncUtilTimeout: 5_000 })

jest.mock('@/components/common/CheckWallet', () => ({
  __esModule: true,
  default({ children }: { children: (ok: boolean) => ReactElement }) {
    return children(true)
  },
}))

jest.mock('@/hooks/useIsTrustedSafe', () => ({
  __esModule: true,
  default: jest.fn(() => true),
}))

jest.mock('@/hooks/useIntervalCounter', () => ({
  __esModule: true,
  default: jest.fn(),
}))

let pollNow: () => void = () => {}

const useManualPolling = (): [number, () => void] => {
  const [count, setCount] = useState(0)
  pollNow = () => setCount((value) => value + 1)
  return [count, () => setCount(0)]
}

const OWNER_A = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER_B = new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'
const OTHER_SAFE = '0x9fC3dc011b461664c835F2527fffb1169b3C213e'
const RPC_URL = 'http://rpc.bulk-section.test'
const VERSION = '1.4.1'
const EXEC_HASH = `0x${'cd'.repeat(32)}`
const PRIVATE_RPC_LABEL = 'My wallet sends this transaction through a private RPC'
const BULK_TEXT =
  'These transactions are executed together in one on-chain transaction. If one of them fails, none is executed.'
const STALE_EXECUTE_CAPTION = 'Execute is unavailable while the Safe data is out of date.'
const RUN_CHANGED = 'These transactions changed. Close and open bulk execute again.'

const CHAIN_STATE: MockSafeChainState = {
  version: VERSION,
  owners: [OWNER_A.address, OWNER_B.address],
  threshold: 2,
  nonce: 3,
  walletNonce: 11,
}

const provider = {} as Eip1193Provider
const multiSendContract = {} as MultiSendCallOnlyContractImplementationType

const signedRecord = (nonce: number, signers: Wallet[] = [OWNER_A, OWNER_B]): PrivateTxRecord =>
  payloadToRecord(
    buildSignedPayload({
      chainId: '1',
      safe: SAFE,
      safeVersion: VERSION,
      tx: buildPrivateTxData({ nonce, value: String(nonce) }),
      signers,
    }),
  )

const hashOf = (data: SafeTransactionData) => calculateSafeTransactionHash(SAFE, data, VERSION, BigInt(1))

let rpcProvider: JsonRpcProvider | undefined

const queuedPage = (safeAddress: string, nonces: number[]) => ({
  results: nonces.map((nonce) => ({
    type: 'TRANSACTION',
    conflictType: 'None',
    transaction: {
      id: `multisig_${safeAddress}_0x${String(nonce).repeat(64)}`,
      executionInfo: { type: 'MULTISIG', nonce },
    },
  })),
})

/** Public queue served by the gateway for SAFE; null answers with an error */
let gatewayQueueNonces: number[] | null = []

const queueHandler = http.get(`${GATEWAY_URL}/v1/chains/1/safes/${SAFE}/transactions/queued`, () =>
  gatewayQueueNonces
    ? HttpResponse.json(queuedPage(SAFE, gatewayQueueNonces))
    : HttpResponse.json({ message: 'unavailable' }, { status: 500 }),
)

/** Reloads the public queue the way the app does after a queue change */
const reloadQueue = (nonces: number[] | null) => {
  gatewayQueueNonces = nonces
  return act(async () => {
    const request = getStoreInstance().dispatch(
      cgwApi.endpoints.transactionsGetTransactionQueueV1.initiate(
        { chainId: '1', safeAddress: SAFE },
        { forceRefetch: true },
      ),
    )
    await request
    request.unsubscribe()
  })
}

const setStoredQueue = (page: ReturnType<typeof queuedPage>) =>
  act(() => {
    getStoreInstance().dispatch(
      txQueueSlice.actions.set({ data: page as unknown as QueuedItemPage, loading: false, loaded: true }),
    )
  })

const setup = (
  records: PrivateTxRecord[],
  chainState: () => MockSafeChainState = () => CHAIN_STATE,
  queueNonces: number[] | null = [],
) => {
  window.history.replaceState(null, '', `/transactions/queue?safe=eth:${SAFE}`)

  const safe = extendedSafeInfoBuilder()
    .with({
      address: { value: SAFE },
      chainId: '1',
      nonce: 3,
      threshold: 2,
      version: VERSION,
      deployed: true,
      owners: [{ value: OWNER_A.address }, { value: OWNER_B.address }],
    })
    .build()
  const chain = chainBuilder().with({ chainId: '1', shortName: 'eth', features: [] }).build()
  jest.spyOn(useChains, 'default').mockReturnValue({ configs: [chain], loading: false })
  jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chain)
  jest.spyOn(useChains, 'useChain').mockReturnValue(chain)
  jest.spyOn(useChains, 'useHasFeature').mockImplementation((feature) => feature === FEATURES.PRIVATE_QUEUE)
  jest.spyOn(wallets, 'getSmartContractWalletStatus').mockResolvedValue('eoa')
  jest.mocked(useIntervalCounter).mockImplementation(useManualPolling)

  gatewayQueueNonces = queueNonces
  server.use(createSafeRpcHandler(RPC_URL, '1', chainState), queueHandler)
  rpcProvider = new JsonRpcProvider(RPC_URL, 1, { staticNetwork: true, batchMaxCount: 1 })
  setWeb3ReadOnly(rpcProvider)

  setSafeSDK({
    createTransaction: async ({ transactions }: { transactions: SafeTransactionData[] }) =>
      new EthSafeTransaction(transactions[0]),
    getTransactionHash: async (tx: SafeTransaction) => hashOf(tx.data),
  } as unknown as Safe)

  jest.spyOn(safeContracts, 'getReadOnlyMultiSendCallOnlyContract').mockResolvedValue(multiSendContract)
  const dispatchSpy = jest.spyOn(txSender, 'dispatchBatchExecution').mockResolvedValue(EXEC_HASH)

  const walletContext: WalletContextType = {
    connectedWallet: { address: OWNER_A.address, chainId: '1', label: 'MetaMask', provider },
    signer: { address: OWNER_A.address, chainId: '1', provider },
    setSignerAddress: jest.fn(),
  }
  const key = privateSafeKey('1', SAFE)

  render(
    <WalletContext.Provider value={walletContext}>
      <PrivateQueueSection />
    </WalletContext.Provider>,
    {
      routerProps: { query: { safe: `eth:${SAFE}` } },
      initialReduxState: {
        safeInfo: { data: safe, loading: false, loaded: true },
        privateQueue: {
          modes: { [key]: 'links' },
          txs: { [key]: Object.fromEntries(records.map((record) => [record.safeTxHash, record])) },
        },
      } as unknown as Partial<RootState>,
    },
  )

  const stored = (record: PrivateTxRecord) =>
    selectPrivateTx(getStoreInstance().getState(), '1', SAFE, record.safeTxHash)
  return { dispatchSpy, stored }
}

const bulkButton = (count: number) => screen.findByRole('button', { name: `Bulk execute ${count} transactions` })
const executeButton = () => screen.getByRole('button', { name: 'Execute' })

const openDialog = async (count: number) => {
  fireEvent.click(await bulkButton(count))
  return screen.findByRole('dialog')
}

describe('PrivateQueueSection bulk execute', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
    jest.restoreAllMocks()
    setSafeSDK(undefined)
    setWeb3ReadOnly(undefined)
    rpcProvider?.destroy()
  })

  it('offers to execute the consecutive signed transactions together', async () => {
    setup([signedRecord(3), signedRecord(4), signedRecord(5, [OWNER_A])])

    expect(await bulkButton(2)).toBeInTheDocument()
  })

  const expectNoBulkButton = () =>
    waitFor(() => expect(screen.queryByRole('button', { name: /^Bulk execute/ })).not.toBeInTheDocument())

  it('hides bulk execute when a single executable transaction is left', async () => {
    const records = [signedRecord(3), signedRecord(4)]
    setup(records)
    expect(await bulkButton(2)).toBeInTheDocument()

    act(() => {
      getStoreInstance().dispatch(
        removePrivateTx({ chainId: '1', safeAddress: SAFE, safeTxHash: records[1].safeTxHash }),
      )
    })

    await expectNoBulkButton()
  })

  it('hides bulk execute when another record of the first nonce has a pending execution', async () => {
    setup([signedRecord(3), signedRecord(4)])
    expect(await bulkButton(2)).toBeInTheDocument()

    act(() => {
      getStoreInstance().dispatch(
        upsertPrivateTx({
          ...signedRecord(3, [OWNER_A]),
          safeTxHash: `0x${'ab'.repeat(32)}`,
          executionTxHash: EXEC_HASH,
        }),
      )
    })

    await expectNoBulkButton()
  })

  it('stops the run at a nonce with a public queued transaction', async () => {
    setup([signedRecord(3), signedRecord(4), signedRecord(5)])
    expect(await bulkButton(3)).toBeInTheDocument()

    await reloadQueue([5])

    expect(await bulkButton(2)).toBeInTheDocument()
  })

  it('hides bulk execute when the public queue of this Safe fails to load', async () => {
    setup([signedRecord(3), signedRecord(4)])
    expect(await bulkButton(2)).toBeInTheDocument()

    await reloadQueue(null)

    await expectNoBulkButton()
  })

  it('ignores the stored queue of another Safe when the queue of this Safe fails to load', async () => {
    setup([signedRecord(3), signedRecord(4)])
    expect(await bulkButton(2)).toBeInTheDocument()

    setStoredQueue(queuedPage(OTHER_SAFE, [3]))
    await reloadQueue(null)

    await expectNoBulkButton()
  })

  it('offers bulk execute once the queue of this Safe loads after a failed first load', async () => {
    setup([signedRecord(3), signedRecord(4)], () => CHAIN_STATE, null)
    setStoredQueue(queuedPage(SAFE, []))
    await reloadQueue(null)

    await reloadQueue([])

    expect(await bulkButton(2)).toBeInTheDocument()
  })

  it('disables Execute when the run changes while the dialog is open', async () => {
    setup([signedRecord(3), signedRecord(4)])
    const dialog = await openDialog(2)
    fireEvent.click(within(dialog).getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())

    await reloadQueue([4])

    expect(await within(dialog).findByText(RUN_CHANGED)).toBeInTheDocument()
    expect(within(dialog).getAllByTestId('private-bulk-row')).toHaveLength(2)
    expect(executeButton()).toBeDisabled()
  })

  it('lists the run and enables Execute only after the checklist', async () => {
    setup([signedRecord(3), signedRecord(4)])

    const dialog = await openDialog(2)

    expect(within(dialog).getByText('Bulk execute')).toBeInTheDocument()
    expect(within(dialog).getByText(BULK_TEXT)).toBeInTheDocument()
    expect(within(dialog).getAllByTestId('private-bulk-row')).toHaveLength(2)
    expect(within(dialog).getAllByText('2/2')).toHaveLength(2)
    expect(within(dialog).getByTestId('private-bulk-execute')).toHaveAttribute('data-dd-privacy', 'hidden')
    expect(executeButton()).toBeDisabled()

    fireEvent.click(within(dialog).getByLabelText(PRIVATE_RPC_LABEL))

    await waitFor(() => expect(executeButton()).toBeEnabled())
  })

  it('executes the run in one transaction and marks every record with its hash', async () => {
    const records = [signedRecord(3), signedRecord(4)]
    const { dispatchSpy, stored } = setup(records)

    const dialog = await openDialog(2)
    fireEvent.click(within(dialog).getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())
    fireEvent.click(executeButton())

    await waitFor(() =>
      expect(records.map((record) => stored(record)?.executionTxHash)).toEqual([EXEC_HASH, EXEC_HASH]),
    )
    expect(dispatchSpy).toHaveBeenCalledTimes(1)
    expect(dispatchSpy.mock.calls[0][0]).toEqual(
      records.map(({ safeTxHash }) => ({ txId: `private_${SAFE}_${safeTxHash}` })),
    )
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('blocks Execute while the Safe data is out of date', async () => {
    let isRpcDown = false
    setup([signedRecord(3), signedRecord(4)], () => {
      if (isRpcDown) throw new Error('rpc down')
      return CHAIN_STATE
    })

    const dialog = await openDialog(2)
    fireEvent.click(within(dialog).getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())

    isRpcDown = true
    act(() => pollNow())

    expect(await within(dialog).findByText(STALE_EXECUTE_CAPTION)).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()
  })
})
