import type { ReactElement } from 'react'
import { Wallet, type Eip1193Provider } from 'ethers'
import type Safe from '@safe-global/protocol-kit'
import { EthSafeSignature, EthSafeTransaction } from '@safe-global/protocol-kit'
import { calculateSafeTransactionHash } from '@safe-global/protocol-kit/dist/src/utils'
import type { SafeTransaction, SafeTransactionData } from '@safe-global/types-kit'
import { act, fireEvent, render, screen, waitFor } from '@/tests/test-utils'
import { fakerChecksummedAddress } from '@/tests/test-utils'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { chainBuilder } from '@/tests/builders/chains'
import * as useChains from '@/hooks/useChains'
import * as wallets from '@/utils/wallets'
import * as txSender from '@/services/tx/tx-sender'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import { getStoreInstance, type RootState } from '@/store'
import { WalletContext, type WalletContextType } from '@/components/common/WalletProvider'
import { TxModalContext } from '@/components/tx-flow'
import { SafeTxContext } from '@/components/tx-flow/SafeTxProvider'
import { TxFlowContext, initialContext, type TxFlowContextType } from '@/components/tx-flow/TxFlowProvider'
import { http, HttpResponse } from 'msw'
import { server } from '@/tests/server'
import { Interface } from 'ethers'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { OperationType } from '@safe-global/types-kit'
import { SafeAppsName } from '@/config/constants'
import { selectBatchBySafe } from '@/store/batchSlice'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { SafeShieldProvider } from '@/features/safe-shield/SafeShieldContext'
import useIsTrustedSafe from '@/hooks/useIsTrustedSafe'
import { selectPrivateTxs } from '../../../store'
import PrivateTxReview from '../index'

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

const TEST_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const SAFE_VERSION = '1.4.1'
const SAFE_NONCE = 4
const EOA_ERROR = 'Private queue supports wallets with a private key (EOA) only.'
const NON_OWNER_ERROR =
  "You are currently not a signer of this Safe Account and won't be able to submit this transaction."
const PRIVACY_TEXT =
  'Anyone with this link can see the transaction. Send it only to co-owners through a private channel.'
const WALLET_CHECK_ERROR = 'Could not check the type of the connected wallet.'
const UNSUPPORTED_VERSION_ERROR =
  "The private queue can't sign for this Safe because its version is unknown or not supported."
const PRIVATE_RPC_LABEL = 'My wallet sends this transaction through a private RPC'
const ADD_TO_BATCH_ERROR = "Couldn't add this transaction to the batch."
const RISK_LABEL = 'I understand the risks and would like to proceed with this transaction.'

const owner = new Wallet(TEST_KEY)
const provider = {} as Eip1193Provider

type Setup = {
  chainId?: string
  threshold?: number
  signerAddress?: string
  isContract?: boolean
  isHedera?: boolean
  isTrusted?: boolean
  version?: string | null
  walletCheckFails?: boolean
  safeTx?: SafeTransaction | null
  flow?: Partial<TxFlowContextType>
}

const buildTxData = (chainSafeNonce = SAFE_NONCE): SafeTransactionData => ({
  to: fakerChecksummedAddress(),
  value: '1000',
  data: '0x',
  operation: 0,
  safeTxGas: '0',
  baseGas: '0',
  gasPrice: '0',
  gasToken: ZERO_ADDRESS,
  refundReceiver: ZERO_ADDRESS,
  nonce: chainSafeNonce,
})

const setup = ({
  chainId = '1',
  threshold = 2,
  signerAddress = owner.address,
  isContract = false,
  isHedera = false,
  isTrusted = true,
  version = SAFE_VERSION,
  walletCheckFails = false,
  safeTx = new EthSafeTransaction(buildTxData()),
  flow = {},
}: Setup = {}) => {
  const safe = extendedSafeInfoBuilder()
    .with({
      chainId,
      nonce: SAFE_NONCE,
      threshold,
      version,
      owners: [{ value: owner.address }, { value: fakerChecksummedAddress() }],
    })
    .build()
  const safeAddress = safe.address.value
  const chain = chainBuilder()
    .with({ chainId, shortName: 'eth', features: isHedera ? [FEATURES.HEDERA] : [] })
    .build()

  jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chain)
  jest.spyOn(useChains, 'useChain').mockReturnValue(chain)
  const walletStatusSpy = jest
    .spyOn(wallets, 'getSmartContractWalletStatus')
    .mockResolvedValue(isContract ? 'contract' : 'eoa')
  if (walletCheckFails) walletStatusSpy.mockRejectedValueOnce(new Error('RPC unavailable'))
  jest.mocked(useIsTrustedSafe).mockReturnValue(isTrusted)

  const hashOf = (data: SafeTransactionData) =>
    calculateSafeTransactionHash(safeAddress, data, SAFE_VERSION, BigInt(chainId))

  const signSpy = jest.spyOn(txSender, 'dispatchTxSigning').mockImplementation(async (tx) => {
    const signed = new EthSafeTransaction(tx.data)
    signed.addSignature(new EthSafeSignature(owner.address, owner.signingKey.sign(hashOf(tx.data)).serialized))
    return signed
  })
  const mockSdk = {
    createTransaction: async ({ transactions }: { transactions: SafeTransactionData[] }) =>
      new EthSafeTransaction(transactions[0]),
    getTransactionHash: async (tx: SafeTransaction) => hashOf(tx.data),
  }
  setSafeSDK(mockSdk as unknown as Safe)

  const executeSpy = jest.spyOn(txSender, 'dispatchTxExecution').mockResolvedValue('0xexecuted')

  const walletContext: WalletContextType = {
    connectedWallet: { address: signerAddress, chainId, label: 'MetaMask', provider },
    signer: { address: signerAddress, chainId, provider },
    setSignerAddress: jest.fn(),
  }
  const setTxFlow = jest.fn()
  const onSubmit = jest.fn()

  render(
    <WalletContext.Provider value={walletContext}>
      <TxModalContext.Provider value={{ txFlow: undefined, setTxFlow, setFullWidth: jest.fn() }}>
        <SafeTxContext.Provider value={{ ...defaultSafeTxContext, safeTx: safeTx ?? undefined }}>
          <TxFlowContext.Provider value={{ ...initialContext, ...flow }}>
            <SafeShieldProvider isDisabled>
              <PrivateTxReview onSubmit={onSubmit} />
            </SafeShieldProvider>
          </TxFlowContext.Provider>
        </SafeTxContext.Provider>
      </TxModalContext.Provider>
    </WalletContext.Provider>,
    {
      initialReduxState: {
        safeInfo: { data: safe, loading: false, loaded: true },
      } as unknown as Partial<RootState>,
    },
  )

  const storedTxs = () => selectPrivateTxs(getStoreInstance().getState(), chainId, safeAddress)
  const draftBatch = () => selectBatchBySafe(getStoreInstance().getState(), chainId, safeAddress)

  return { safeAddress, onSubmit, setTxFlow, signSpy, executeSpy, storedTxs, draftBatch, walletStatusSpy }
}

const defaultSafeTxContext = {
  setSafeTx: jest.fn(),
  setSafeMessage: jest.fn(),
  setSafeTxError: jest.fn(),
  setNonce: jest.fn(),
  setNonceNeeded: jest.fn(),
  setSafeTxGas: jest.fn(),
  setTxOrigin: jest.fn(),
  isReadOnly: false,
}

const signButton = () => screen.getByRole('button', { name: 'Sign and create link' })
const addToBatchButton = () => screen.queryByRole('button', { name: 'Add to batch' })

const batchIface = new Interface(['function multiSend(bytes transactions)'])
const CREATION_FLOW: Partial<TxFlowContextType> = { isCreation: true, isBatch: false, isBatchable: true }

const spyGatewayRequests = () => {
  const spy = jest.fn()
  server.use(
    http.all(/\/(propose|preview)$/, ({ request }) => {
      spy(request.url)
      return HttpResponse.json({})
    }),
  )
  return spy
}

describe('PrivateTxReview', () => {
  afterEach(() => {
    jest.restoreAllMocks()
    setSafeSDK(undefined)
  })

  it('shows a skeleton while the transaction is being built', () => {
    setup({ safeTx: null })

    expect(screen.getByTestId('private-tx-review')).toHaveAttribute('data-dd-privacy', 'hidden')
    expect(screen.queryByRole('button', { name: 'Sign and create link' })).not.toBeInTheDocument()
  })

  it('blocks smart contract signers', async () => {
    setup({ isContract: true })

    expect(await screen.findByText(EOA_ERROR)).toBeInTheDocument()
    expect(signButton()).toBeDisabled()
  })

  it('blocks Hedera chains', async () => {
    setup({ isHedera: true })

    expect(await screen.findByText(EOA_ERROR)).toBeInTheDocument()
    expect(signButton()).toBeDisabled()
  })

  it('shows a failed wallet type check and lets the user retry it', async () => {
    const { walletStatusSpy } = setup({ walletCheckFails: true })

    expect(await screen.findByText(WALLET_CHECK_ERROR)).toBeInTheDocument()
    expect(screen.queryByText(EOA_ERROR)).not.toBeInTheDocument()
    expect(signButton()).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }))

    await waitFor(() => expect(signButton()).toBeEnabled())
    expect(screen.queryByText(WALLET_CHECK_ERROR)).not.toBeInTheDocument()
    expect(walletStatusSpy).toHaveBeenCalledTimes(2)
  })

  it('explains why signing is unavailable for an unknown Safe version', async () => {
    setup({ version: null })

    expect(await screen.findByText(UNSUPPORTED_VERSION_ERROR)).toBeInTheDocument()
    expect(signButton()).toBeDisabled()
  })

  it('blocks non-owners', async () => {
    setup({ signerAddress: fakerChecksummedAddress() })

    expect(await screen.findByText(NON_OWNER_ERROR)).toBeInTheDocument()
    expect(signButton()).toBeDisabled()
  })

  it('signs, stores the transaction, shows the share link and submits a private tx id', async () => {
    const { onSubmit, signSpy, storedTxs, setTxFlow, safeAddress } = setup()

    await waitFor(() => expect(signButton()).toBeEnabled())
    fireEvent.click(signButton())

    expect(await screen.findByText(PRIVACY_TEXT)).toBeInTheDocument()
    expect(signSpy.mock.calls[0][2]).toBeUndefined()

    const [record] = storedTxs()
    expect(record.signatures[owner.address.toLowerCase()]).toBeDefined()
    expect(record.tx.nonce).toBe(SAFE_NONCE)

    expect(onSubmit).toHaveBeenCalledTimes(1)
    const { txId } = onSubmit.mock.calls[0][0]
    expect(txId.startsWith('private_')).toBe(true)
    expect(txId).toBe(`private_${safeAddress}_${record.safeTxHash}`)
    expect(setTxFlow).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Sign and create link', hidden: true })).toBeDisabled()

    fireEvent.click(screen.getByRole('button', { name: 'Done' }))
    expect(setTxFlow).toHaveBeenCalledWith(undefined)
  })

  it('requires a risk confirmation before signing from an untrusted Safe', async () => {
    const { signSpy } = setup({ isTrusted: false })

    expect(await screen.findByText(RISK_LABEL)).toBeInTheDocument()
    expect(screen.getByText('Untrusted Safe')).toBeInTheDocument()
    expect(signButton()).toBeDisabled()

    fireEvent.click(screen.getByLabelText(RISK_LABEL))
    await waitFor(() => expect(signButton()).toBeEnabled())

    fireEvent.click(signButton())
    await waitFor(() => expect(signSpy).toHaveBeenCalled())
  })

  it('requires a risk confirmation before executing from an untrusted Safe', async () => {
    setup({ isTrusted: false, threshold: 1, chainId: '10' })

    const executeButton = await screen.findByRole('button', { name: 'Execute' })
    expect(executeButton).toBeDisabled()

    fireEvent.click(screen.getByLabelText(RISK_LABEL))
    await waitFor(() => expect(executeButton).toBeEnabled())
  })

  it('does not store anything when signing fails', async () => {
    const { signSpy, storedTxs, onSubmit } = setup()
    signSpy.mockRejectedValueOnce(new Error('Signing failed'))

    await waitFor(() => expect(signButton()).toBeEnabled())
    fireEvent.click(signButton())

    expect(await screen.findByText('Signing failed')).toBeInTheDocument()
    expect(storedTxs()).toEqual([])
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('hides execution when the threshold is above 1', async () => {
    setup({ threshold: 2 })

    await waitFor(() => expect(signButton()).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Execute' })).not.toBeInTheDocument()
  })

  it('hides execution for a future nonce', async () => {
    setup({ threshold: 1, safeTx: new EthSafeTransaction(buildTxData(SAFE_NONCE + 1)) })

    await waitFor(() => expect(signButton()).toBeEnabled())
    expect(screen.queryByRole('button', { name: 'Execute' })).not.toBeInTheDocument()
  })

  it('executes a threshold 1 transaction once the checklist is confirmed', async () => {
    const { executeSpy, storedTxs, onSubmit, setTxFlow, signSpy } = setup({ threshold: 1, chainId: '1' })

    const executeButton = await screen.findByRole('button', { name: 'Execute' })
    await waitFor(() => expect(signButton()).toBeEnabled())
    expect(executeButton).toBeDisabled()

    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    await waitFor(() => expect(executeButton).toBeEnabled())
    fireEvent.click(executeButton)

    await waitFor(() => expect(onSubmit).toHaveBeenCalled())
    expect(signSpy).not.toHaveBeenCalled()
    expect(executeSpy).toHaveBeenCalledTimes(1)

    const [record] = storedTxs()
    expect(record.executionTxHash).toBe('0xexecuted')
    expect(onSubmit).toHaveBeenCalledWith({ txId: expect.stringMatching(/^private_/), isExecuted: true })
    expect(setTxFlow).toHaveBeenCalledWith(undefined)
  })

  it('enables execution right away on a chain without a public mempool', async () => {
    setup({ threshold: 1, chainId: '10' })

    const executeButton = await screen.findByRole('button', { name: 'Execute' })
    await waitFor(() => expect(executeButton).toBeEnabled())
  })

  describe('Add to batch', () => {
    it('is shown for a call created in a new transaction flow', async () => {
      setup({ flow: CREATION_FLOW })

      await waitFor(() => expect(addToBatchButton()).toBeEnabled())
    })

    it.each<[string, Partial<TxFlowContextType>]>([
      ['the flow confirms a batch', { ...CREATION_FLOW, isBatch: true }],
      ['the flow is not batchable', { ...CREATION_FLOW, isBatchable: false }],
      ['the transaction already exists', { ...CREATION_FLOW, isCreation: false }],
    ])('is hidden when %s', async (_, flow) => {
      setup({ flow })

      await waitFor(() => expect(signButton()).toBeEnabled())
      expect(addToBatchButton()).not.toBeInTheDocument()
    })

    it('is hidden for a delegate call that is not a Transaction Builder MultiSend', async () => {
      setup({
        flow: CREATION_FLOW,
        safeTx: new EthSafeTransaction({ ...buildTxData(), operation: OperationType.DelegateCall }),
      })

      await waitFor(() => expect(signButton()).toBeEnabled())
      expect(addToBatchButton()).not.toBeInTheDocument()
    })

    it('is hidden when the Safe pays the fees', async () => {
      setup({
        flow: CREATION_FLOW,
        safeTx: new EthSafeTransaction({ ...buildTxData(), gasPrice: '1', gasToken: fakerChecksummedAddress() }),
      })

      await waitFor(() => expect(signButton()).toBeEnabled())
      expect(addToBatchButton()).not.toBeInTheDocument()
    })

    it('is hidden for a non-owner', async () => {
      setup({ flow: CREATION_FLOW, signerAddress: fakerChecksummedAddress() })

      expect(await screen.findByText(NON_OWNER_ERROR)).toBeInTheDocument()
      expect(addToBatchButton()).not.toBeInTheDocument()
    })

    it.each([
      ['unknown', null],
      ['unsupported', '1.1.1'],
    ])('is hidden for an %s Safe version', async (_, version) => {
      const { walletStatusSpy } = setup({ flow: CREATION_FLOW, version })

      expect(await screen.findByText(UNSUPPORTED_VERSION_ERROR)).toBeInTheDocument()
      await waitFor(() => expect(walletStatusSpy).toHaveBeenCalled())
      await act(() => Promise.resolve())
      expect(addToBatchButton()).not.toBeInTheDocument()
    })

    it('is disabled once the transaction was signed and shared', async () => {
      setup({ flow: CREATION_FLOW })

      await waitFor(() => expect(signButton()).toBeEnabled())
      fireEvent.click(signButton())

      expect(await screen.findByText(PRIVACY_TEXT)).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Add to batch', hidden: true })).toBeDisabled()
    })

    it('shows a fixed error and adds nothing when the MultiSend data cannot be decoded', async () => {
      const malformed = `${batchIface.getFunction('multiSend')?.selector}${'ab'.repeat(40)}`
      const { draftBatch, setTxFlow, onSubmit } = setup({
        flow: CREATION_FLOW,
        safeTx: new EthSafeTransaction({ ...buildTxData(), data: malformed }),
      })

      await waitFor(() => expect(addToBatchButton()).toBeEnabled())
      fireEvent.click(addToBatchButton() as HTMLElement)

      expect(await screen.findByText(ADD_TO_BATCH_ERROR)).toBeInTheDocument()
      expect(document.body.textContent).not.toContain('ab'.repeat(40))
      expect(draftBatch()).toEqual([])
      expect(onSubmit).not.toHaveBeenCalled()
      expect(setTxFlow).not.toHaveBeenCalled()
    })

    it('adds a call to the draft batch locally and closes the flow', async () => {
      const gatewaySpy = spyGatewayRequests()
      const txData = buildTxData()
      const { draftBatch, setTxFlow, signSpy, storedTxs, onSubmit } = setup({
        flow: CREATION_FLOW,
        safeTx: new EthSafeTransaction(txData),
      })

      await waitFor(() => expect(addToBatchButton()).toBeEnabled())
      fireEvent.click(addToBatchButton() as HTMLElement)

      await waitFor(() => expect(setTxFlow).toHaveBeenCalledWith(undefined))
      expect(draftBatch().map((item) => item.txData)).toEqual([
        { to: txData.to, value: txData.value, data: txData.data, operation: OperationType.Call },
      ])
      expect(onSubmit).toHaveBeenCalledWith({ isExecuted: false })
      expect(signSpy).not.toHaveBeenCalled()
      expect(storedTxs()).toEqual([])
      expect(gatewaySpy).not.toHaveBeenCalled()
    })

    it('splits a Transaction Builder MultiSend into separate draft batch items', async () => {
      const gatewaySpy = spyGatewayRequests()
      const calls = [
        { to: fakerChecksummedAddress(), value: '1', data: '0x', operation: OperationType.Call },
        { to: fakerChecksummedAddress(), value: '0', data: '0x12345678', operation: OperationType.Call },
      ]
      const { draftBatch } = setup({
        flow: { ...CREATION_FLOW, data: { app: { name: SafeAppsName.TRANSACTION_BUILDER } } },
        safeTx: new EthSafeTransaction({
          ...buildTxData(),
          to: fakerChecksummedAddress(),
          value: '0',
          operation: OperationType.DelegateCall,
          data: batchIface.encodeFunctionData('multiSend', [encodeMultiSendData(calls)]),
        }),
      })

      await waitFor(() => expect(addToBatchButton()).toBeEnabled())
      fireEvent.click(addToBatchButton() as HTMLElement)

      await waitFor(() => expect(draftBatch()).toHaveLength(2))
      expect(draftBatch().map((item) => item.txData)).toEqual(calls)
      expect(gatewaySpy).not.toHaveBeenCalled()
    })
  })
})
