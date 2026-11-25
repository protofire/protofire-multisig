import { useState, type ReactElement } from 'react'
import { JsonRpcProvider, Wallet, type Eip1193Provider } from 'ethers'
import type Safe from '@safe-global/protocol-kit'
import { EthSafeSignature, EthSafeTransaction } from '@safe-global/protocol-kit'
import { calculateSafeTransactionHash } from '@safe-global/protocol-kit/dist/src/utils'
import type { SafeTransaction, SafeTransactionData } from '@safe-global/types-kit'
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@/tests/test-utils'
import { getMultiSendCallOnlyDeployments } from '@safe-global/safe-deployments'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { Interface } from 'ethers'
import useIntervalCounter from '@/hooks/useIntervalCounter'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { chainBuilder } from '@/tests/builders/chains'
import { server } from '@/tests/server'
import * as useChains from '@/hooks/useChains'
import { FEATURES } from '@safe-global/utils/utils/chains'
import * as wallets from '@/utils/wallets'
import * as txSender from '@/services/tx/tx-sender'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import useIsTrustedSafe from '@/hooks/useIsTrustedSafe'
import { setWeb3ReadOnly } from '@/hooks/wallets/web3ReadOnly'
import { getStoreInstance, type RootState } from '@/store'
import { PendingStatus, PendingTxType, selectPendingTxs, setPendingTx } from '@/store/pendingTxsSlice'
import { WalletContext, type WalletContextType } from '@/components/common/WalletProvider'
import { AppRoutes } from '@/config/routes'
import { privateSafeKey } from '../../../utils/safeKey'
import { selectPrivateTx, selectPrivateTxs } from '../../../store'
import { createSafeRpcHandler, type MockSafeChainState } from '../../../testing/safeRpc'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../../testing/signedPayload'
import type { PrivateTxRecord } from '../../../types'
import { UNSEEN_AFTER_MISSED_POLLS } from '../../../hooks/usePrivateExecutionCheck'
import PrivateTxDetails from '../index'

// on-chain reads go through MSW, which is slow when many suites run in parallel
configure({ asyncUtilTimeout: 5_000 })

jest.mock('@/components/common/CheckWallet', () => ({
  __esModule: true,
  default({ children }: { children: (ok: boolean) => ReactElement }) {
    return children(true)
  },
}))

jest.mock('@/hooks/useIntervalCounter', () => ({
  __esModule: true,
  default: jest.fn(),
}))

const actualUseIntervalCounter = jest.requireActual<{ default: typeof useIntervalCounter }>(
  '@/hooks/useIntervalCounter',
).default

const useManualPolling = (): [number, () => void] => {
  const [count, setCount] = useState(0)
  pollNow = () => setCount((value) => value + 1)
  return [count, () => setCount(0)]
}

jest.mock('@/hooks/useIsTrustedSafe', () => ({
  __esModule: true,
  default: jest.fn(() => true),
}))

const OWNER_A = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER_B = new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const STRANGER = new Wallet('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a')
const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'
const RPC_URL = 'http://rpc.details.test'
const VERSION = '1.4.1'
const EXECUTION_SUBMITTED =
  'Execution submitted. Waiting for it to be confirmed on-chain. If it never confirms, delete this transaction from this browser and import its link again.'
const EXECUTION_FAILED = 'Execution failed on-chain. You can try again.'
const EXECUTION_UNSEEN =
  'This execution has not appeared on-chain yet. If you are sure it was dropped, you can try again.'
const STALE_EXECUTE_CAPTION = 'Execute is unavailable while the Safe data is out of date.'
const EXEC_HASH = `0x${'ee'.repeat(32)}`
const RISK_LABEL = 'I understand the risks and would like to proceed with this transaction.'
const PRIVATE_RPC_LABEL = 'My wallet sends this transaction through a private RPC'

const provider = {} as Eip1193Provider
const STALE_STATE_WARNING = 'Could not refresh this Safe from the network. The data shown may be out of date.'
const MULTI_SEND = new Interface(['function multiSend(bytes transactions)'])
const encodeMultiSend = (txs: Parameters<typeof encodeMultiSendData>[0]) =>
  MULTI_SEND.encodeFunctionData('multiSend', [encodeMultiSendData(txs)])
let pollNow: () => void = () => {}

const signedRecord = (signers: Wallet[], nonce = 3): PrivateTxRecord =>
  payloadToRecord(
    buildSignedPayload({ chainId: '1', safe: SAFE, safeVersion: VERSION, tx: buildPrivateTxData({ nonce }), signers }),
  )

const hashOf = (data: SafeTransactionData) => calculateSafeTransactionHash(SAFE, data, VERSION, BigInt(1))

let rpcProvider: JsonRpcProvider | undefined

const CHAIN_STATE: MockSafeChainState = {
  version: VERSION,
  owners: [OWNER_A.address, OWNER_B.address],
  threshold: 2,
  nonce: 3,
}

type Options = {
  signer?: Wallet
  safeInfoOwners?: string[]
  isTrusted?: boolean
  isReady?: boolean
  chainState?: MockSafeChainState | (() => MockSafeChainState)
  manualPolling?: boolean
  routeId?: string
}

const LOCAL_ID = '5ec2e7'.padEnd(32, 'a')

const setup = (
  record: PrivateTxRecord,
  {
    signer = OWNER_A,
    safeInfoOwners = [OWNER_A.address, OWNER_B.address],
    isTrusted = true,
    isReady = true,
    chainState = CHAIN_STATE,
    manualPolling = false,
    routeId = LOCAL_ID,
  }: Options = {},
) => {
  window.history.replaceState(null, '', `/transactions/private?safe=eth:${SAFE}&id=${routeId}`)

  const safe = extendedSafeInfoBuilder()
    .with({
      address: { value: SAFE },
      chainId: '1',
      nonce: 3,
      threshold: 2,
      version: VERSION,
      deployed: true,
      owners: safeInfoOwners.map((value) => ({ value })),
    })
    .build()
  const chain = chainBuilder().with({ chainId: '1', shortName: 'eth', features: [] }).build()
  jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chain)
  jest.spyOn(useChains, 'useChain').mockReturnValue(chain)
  jest.spyOn(useChains, 'useHasFeature').mockImplementation((feature) => feature === FEATURES.PRIVATE_QUEUE)
  jest.spyOn(wallets, 'getSmartContractWalletStatus').mockResolvedValue('eoa')
  jest.mocked(useIsTrustedSafe).mockReturnValue(isTrusted)
  jest.mocked(useIntervalCounter).mockImplementation(manualPolling ? useManualPolling : actualUseIntervalCounter)

  server.use(createSafeRpcHandler(RPC_URL, '1', chainState))
  rpcProvider = new JsonRpcProvider(RPC_URL, 1, { staticNetwork: true, batchMaxCount: 1 })
  setWeb3ReadOnly(rpcProvider)

  setSafeSDK({
    createTransaction: async ({ transactions }: { transactions: SafeTransactionData[] }) =>
      new EthSafeTransaction(transactions[0]),
    getTransactionHash: async (tx: SafeTransaction) => hashOf(tx.data),
  } as unknown as Safe)

  const signSpy = jest.spyOn(txSender, 'dispatchTxSigning').mockImplementation(async (tx) => {
    const signed = new EthSafeTransaction(tx.data)
    tx.signatures.forEach((signature) => signed.addSignature(signature))
    signed.addSignature(new EthSafeSignature(signer.address, signer.signingKey.sign(hashOf(tx.data)).serialized))
    return signed
  })
  const executeSpy = jest.spyOn(txSender, 'dispatchTxExecution').mockResolvedValue(EXEC_HASH)

  const walletContext: WalletContextType = {
    connectedWallet: { address: signer.address, chainId: '1', label: 'MetaMask', provider },
    signer: { address: signer.address, chainId: '1', provider },
    setSignerAddress: jest.fn(),
  }
  const push = jest.fn(() => Promise.resolve(true))
  const key = privateSafeKey('1', SAFE)

  render(
    <WalletContext.Provider value={walletContext}>
      <PrivateTxDetails />
    </WalletContext.Provider>,
    {
      routerProps: {
        pathname: AppRoutes.transactions.private,
        query: isReady ? { safe: `eth:${SAFE}`, id: routeId } : {},
        isReady,
        push,
      },
      initialReduxState: {
        safeInfo: { data: safe, loading: false, loaded: true },
        privateQueue: {
          modes: { [key]: 'links' },
          txs: { [key]: { [record.safeTxHash]: { localId: LOCAL_ID, ...record } } },
        },
      } as unknown as Partial<RootState>,
    },
  )

  const stored = () => selectPrivateTx(getStoreInstance().getState(), '1', SAFE, record.safeTxHash)
  return { push, signSpy, executeSpy, stored }
}

const executeButton = () => screen.getByRole('button', { name: 'Execute' })
const signAndExecuteButton = () => screen.getByRole('button', { name: 'Sign and execute' })

describe('PrivateTxDetails', () => {
  afterEach(() => {
    cleanup()
    window.localStorage.clear()
    jest.restoreAllMocks()
    setSafeSDK(undefined)
    setWeb3ReadOnly(undefined)
    rpcProvider?.destroy()
  })

  it('disables Execute while awaiting signatures and lists signature checks', async () => {
    setup(signedRecord([OWNER_A, STRANGER]))

    expect(await screen.findByText('Awaiting signatures')).toBeInTheDocument()
    expect(screen.getByTestId('private-tx-details')).toHaveAttribute('data-dd-privacy', 'hidden')
    expect(executeButton()).toBeDisabled()
    expect(screen.getByText('Valid')).toBeInTheDocument()
    expect(screen.getByText('Not an owner')).toBeInTheDocument()
    expect(screen.queryByText(PRIVATE_RPC_LABEL)).not.toBeInTheDocument()
  })

  it('executes a ready transaction after the checklist and marks it executed', async () => {
    const { executeSpy, stored } = setup(signedRecord([OWNER_A, OWNER_B]))

    expect(await screen.findByText('Ready to execute')).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()

    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())
    fireEvent.click(executeButton())

    await waitFor(() => expect(stored()?.executionTxHash).toBe(EXEC_HASH))
    expect(executeSpy).toHaveBeenCalledTimes(1)
    expect(await screen.findByText(EXECUTION_SUBMITTED)).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()
  })

  it('signs and executes at once when only the connected owner signature is missing', async () => {
    const { executeSpy, signSpy, stored } = setup(signedRecord([OWNER_B]), { signer: OWNER_A })

    expect(await screen.findByText('Awaiting signatures')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Execute' })).not.toBeInTheDocument()
    expect(signAndExecuteButton()).toBeDisabled()

    fireEvent.click(await screen.findByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(signAndExecuteButton()).toBeEnabled())
    fireEvent.click(signAndExecuteButton())

    await waitFor(() => expect(stored()?.executionTxHash).toBe(EXEC_HASH))
    expect(signSpy).not.toHaveBeenCalled()
    const [, safeTx, , , , signerAddress] = executeSpy.mock.calls[0]
    expect([...safeTx.signatures.keys()]).toEqual([OWNER_B.address.toLowerCase()])
    expect(signerAddress).toBe(OWNER_A.address)
  })

  it('does not offer sign and execute when more than one signature is missing', async () => {
    setup(signedRecord([STRANGER]), { signer: OWNER_A })

    expect(await screen.findByText('Awaiting signatures')).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Sign and execute' })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(PRIVATE_RPC_LABEL)).not.toBeInTheDocument()
  })

  it('does not offer sign and execute to a wallet that is not an owner', async () => {
    setup(signedRecord([OWNER_B]), { signer: STRANGER })

    expect(await screen.findByText('Awaiting signatures')).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()
    expect(screen.queryByRole('button', { name: 'Sign and execute' })).not.toBeInTheDocument()
  })

  it('signs, merges the signature and opens the share dialog', async () => {
    const { signSpy, stored } = setup(signedRecord([OWNER_B]), { signer: OWNER_A })

    const signButton = await screen.findByRole('button', { name: 'Sign' })
    await waitFor(() => expect(signButton).toBeEnabled())
    fireEvent.click(signButton)

    expect(await screen.findByTestId('share-link-dialog')).toBeInTheDocument()
    expect(signSpy).toHaveBeenCalledTimes(1)
    expect(Object.keys(stored()?.signatures ?? {}).sort()).toEqual(
      [OWNER_A.address.toLowerCase(), OWNER_B.address.toLowerCase()].sort(),
    )
  })

  it('opens the share dialog', async () => {
    setup(signedRecord([OWNER_A]))

    fireEvent.click(await screen.findByRole('button', { name: 'Share link' }))

    expect(await screen.findByTestId('share-link-dialog')).toBeInTheDocument()
  })

  it('deletes the transaction from this browser', async () => {
    const record = signedRecord([OWNER_A])
    const { push } = setup(record)
    const txId = `private_${SAFE}_${record.safeTxHash}`
    const otherTxId = `private_${SAFE}_0x${'ab'.repeat(32)}`
    const pendingExecution = {
      chainId: '1',
      safeAddress: SAFE,
      nonce: 3,
      status: PendingStatus.PROCESSING,
      txType: PendingTxType.CUSTOM_TX,
      txHash: EXEC_HASH,
      signerAddress: OWNER_A.address,
      signerNonce: 0,
      submittedAt: 0,
      data: '0x1234',
      to: SAFE,
    } as const
    act(() => {
      getStoreInstance().dispatch(setPendingTx({ ...pendingExecution, txId }))
      getStoreInstance().dispatch(setPendingTx({ ...pendingExecution, txId: otherTxId }))
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Delete from this browser' }))
    expect(selectPrivateTxs(getStoreInstance().getState(), '1', SAFE)).toHaveLength(1)
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }))

    expect(selectPrivateTxs(getStoreInstance().getState(), '1', SAFE)).toHaveLength(0)
    expect(Object.keys(selectPendingTxs(getStoreInstance().getState()))).toEqual([otherTxId])
    expect(push).toHaveBeenCalledWith({ pathname: AppRoutes.transactions.queue, query: { safe: `eth:${SAFE}` } })
  })

  it('keeps the cancelled delete', async () => {
    setup(signedRecord([OWNER_A]))

    fireEvent.click(await screen.findByRole('button', { name: 'Delete from this browser' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }))

    expect(selectPrivateTxs(getStoreInstance().getState(), '1', SAFE)).toHaveLength(1)
  })

  it('verifies against on-chain owners, not the loaded Safe info', async () => {
    setup(signedRecord([OWNER_B]), { signer: OWNER_A, safeInfoOwners: [STRANGER.address] })

    expect(await screen.findByText('Valid')).toBeInTheDocument()
    expect(screen.getByText('1/2')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign' })).toBeEnabled())
  })

  it('requires the risk confirmation for an untrusted Safe', async () => {
    setup(signedRecord([OWNER_A, OWNER_B]), { isTrusted: false })

    expect(await screen.findByText('Ready to execute')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    expect(await screen.findByText(RISK_LABEL)).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()

    fireEvent.click(screen.getByLabelText(RISK_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())
  })

  it('looks the transaction up by its local id, not by its hash', async () => {
    const record = signedRecord([OWNER_A])
    setup(record, { routeId: record.safeTxHash })

    expect(await screen.findByText('This transaction is not stored in this browser.')).toBeInTheDocument()
  })

  it('waits for the router before looking up the transaction', () => {
    setup(signedRecord([OWNER_A]), { isReady: false })

    expect(screen.queryByText('This transaction is not stored in this browser.')).not.toBeInTheDocument()
  })

  it('warns when the on-chain state cannot be refreshed and blocks execution', async () => {
    let isRpcDown = false
    const chainState = () => {
      if (isRpcDown) throw new Error('rpc down')
      return CHAIN_STATE
    }
    setup(signedRecord([OWNER_A, OWNER_B]), { chainState, manualPolling: true })

    expect(await screen.findByText('Ready to execute')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())

    isRpcDown = true
    act(() => pollNow())

    expect(await screen.findByText(STALE_STATE_WARNING)).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()
    expect(screen.getByText(STALE_EXECUTE_CAPTION)).toBeInTheDocument()
  })

  it('asks for the checklist again when the transaction becomes ready again', async () => {
    let threshold = 2
    setup(signedRecord([OWNER_A, OWNER_B]), {
      chainState: () => ({ ...CHAIN_STATE, threshold }),
      manualPolling: true,
    })

    expect(await screen.findByText('Ready to execute')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())

    threshold = 3
    act(() => pollNow())
    expect(await screen.findByText('Awaiting signatures')).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()

    const enabledMoments: boolean[] = []
    const observer = new MutationObserver(() => enabledMoments.push(!executeButton().hasAttribute('disabled')))
    observer.observe(executeButton(), { attributes: true, attributeFilter: ['disabled'] })
    threshold = 2
    act(() => pollNow())
    expect(await screen.findByText('Ready to execute')).toBeInTheDocument()
    await act(() => new Promise((resolve) => setTimeout(resolve, 30)))

    observer.disconnect()
    expect(enabledMoments).not.toContain(true)
    expect(screen.getByLabelText(PRIVATE_RPC_LABEL)).not.toBeChecked()
    expect(executeButton()).toBeDisabled()
  })

  const executeReadyTx = async (executions: MockSafeChainState['executions']) => {
    const { stored } = setup(signedRecord([OWNER_A, OWNER_B]), {
      chainState: { ...CHAIN_STATE, executions },
      manualPolling: true,
    })
    expect(await screen.findByText('Ready to execute')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton()).toBeEnabled())
    fireEvent.click(executeButton())
    await waitFor(() => expect(stored()?.executionTxHash).toBe(EXEC_HASH))
    return { stored }
  }

  const pollTimes = async (count: number) => {
    for (let poll = 0; poll < count; poll++) {
      act(() => pollNow())
      await act(() => new Promise((resolve) => setTimeout(resolve, 30)))
    }
  }

  it('re-enables Execute after the execution reverted on-chain', async () => {
    const { stored } = await executeReadyTx({ [EXEC_HASH]: 'reverted' })

    expect(await screen.findByText(EXECUTION_FAILED)).toBeInTheDocument()
    await waitFor(() => expect(executeButton()).toBeEnabled())
    expect(stored()?.executionTxHash).toBeUndefined()
  })

  it('keeps Execute disabled while the execution is pending', async () => {
    const { stored } = await executeReadyTx({ [EXEC_HASH]: 'pending' })

    await pollTimes(UNSEEN_AFTER_MISSED_POLLS + 1)

    expect(screen.getByText(EXECUTION_SUBMITTED)).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()
    expect(stored()?.executionTxHash).toBe(EXEC_HASH)
  })

  it('keeps Execute disabled when the execution is not seen and offers a manual retry', async () => {
    const { stored } = await executeReadyTx({})

    expect(await screen.findByText(EXECUTION_SUBMITTED)).toBeInTheDocument()

    await pollTimes(UNSEEN_AFTER_MISSED_POLLS + 2)

    expect(await screen.findByText(EXECUTION_UNSEEN)).toBeInTheDocument()
    expect(executeButton()).toBeDisabled()
    expect(stored()?.executionTxHash).toBe(EXEC_HASH)

    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))

    await waitFor(() => expect(executeButton()).toBeEnabled())
    expect(stored()?.executionTxHash).toBeUndefined()
    expect(screen.queryByText(EXECUTION_UNSEEN)).not.toBeInTheDocument()
  })

  it('does not show a delegate call verdict before the Safe version is known', async () => {
    const [multiSend] = [
      getMultiSendCallOnlyDeployments({ version: '1.4.1', network: '1' })!.networkAddresses['1'],
    ].flat()
    const batch = encodeMultiSend([{ to: OWNER_B.address, value: '1', data: '0x', operation: 0 }])
    const record = payloadToRecord(
      buildSignedPayload({
        chainId: '1',
        safe: SAFE,
        safeVersion: VERSION,
        tx: buildPrivateTxData({ to: multiSend, data: batch, operation: 1, value: '0', nonce: 3 }),
        signers: [OWNER_A],
      }),
    )
    setup(record)

    expect(screen.queryByText('Unexpected delegate call')).not.toBeInTheDocument()
    expect(await screen.findByText('Awaiting signatures')).toBeInTheDocument()
    expect(screen.queryByText('Unexpected delegate call')).not.toBeInTheDocument()
  })
})
