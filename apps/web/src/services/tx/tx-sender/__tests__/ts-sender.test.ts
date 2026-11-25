import type { TransactionDetails } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import type Safe from '@safe-global/protocol-kit'
import type { SafeTransactionData } from '@safe-global/types-kit'
import type { MultiSendCallOnlyContractImplementationType } from '@safe-global/protocol-kit'
import extractTxInfo from '../../extractTxInfo'
import * as txEvents from '../../txEvents'
import {
  createTx,
  createExistingTx,
  createRejectTx,
  dispatchTxExecution,
  dispatchTxProposal,
  dispatchTxSigning,
  dispatchTxRelay,
  dispatchBatchExecution,
  dispatchBatchExecutionRelay,
} from '..'
import * as sdk from '../sdk'
import {
  BrowserProvider,
  type TransactionReceipt,
  zeroPadValue,
  type JsonRpcProvider,
  type JsonRpcSigner,
} from 'ethers'
import * as safeContracts from '@/services/contracts/safeContracts'
import type { SafeState } from '@safe-global/store/gateway/AUTO_GENERATED/safes'
import type { Chain } from '@safe-global/store/gateway/AUTO_GENERATED/chains'
import { chainBuilder } from '@/tests/builders/chains'
import { FEATURES } from '@/utils/featureToggled'

import * as web3 from '@/hooks/wallets/web3'
import { http, HttpResponse } from 'msw'
import { server } from '@/tests/server'
import { GATEWAY_URL } from '@/config/gateway'
import { toBeHex } from 'ethers'
import { generatePreValidatedSignature } from '@safe-global/protocol-kit'
import { createMockSafeTransaction } from '@/tests/transactions'
import { MockEip1193Provider } from '@/tests/mocks/providers'
import { SimpleTxWatcher } from '@/utils/SimpleTxWatcher'

jest.mock('@/services/tx/txMonitor', () => ({
  waitForRelayedTx: jest.fn(),
}))

const SIGNER_ADDRESS = '0x1234567890123456789012345678901234567890'
const TX_HASH = '0x1234567890'

// Mock extractTxInfo
jest.mock('../../extractTxInfo', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    txParams: {},
    signatures: [],
  })),
}))

// Mock Safe SDK
const mockSafeSDK = {
  createTransaction: jest.fn(() => ({
    signatures: new Map(),
    addSignature: jest.fn(),
    data: {
      nonce: 1,
    },
  })),
  createRejectionTransaction: jest.fn(() => ({
    addSignature: jest.fn(),
  })),
  signTransaction: jest.fn(),
  executeTransaction: jest.fn(() =>
    Promise.resolve({
      hash: TX_HASH,
      transactionResponse: {
        wait: jest.fn(() => Promise.resolve({})),
      },
    }),
  ),
  connect: jest.fn(() => Promise.resolve(mockSafeSDK)),
  getChainId: jest.fn(() => Promise.resolve(4)),
  getAddress: jest.fn(() => '0x0000000000000000000000000000000000000123'),
  getTransactionHash: jest.fn(() => Promise.resolve('0x1234567890')),
  getContractVersion: jest.fn(() => Promise.resolve('1.1.1')),
  getEthAdapter: jest.fn(() => ({
    getSignerAddress: jest.fn(() => Promise.resolve(SIGNER_ADDRESS)),
  })),
} as unknown as Safe

describe('txSender', () => {
  beforeAll(() => {
    const mockBrowserProvider = new BrowserProvider(MockEip1193Provider)

    jest.spyOn(mockBrowserProvider, 'getSigner').mockImplementation(
      async () =>
        Promise.resolve({
          getAddress: jest.fn(() => Promise.resolve('0x0000000000000000000000000000000000000123')),
          provider: MockEip1193Provider,
        }) as unknown as JsonRpcSigner,
    )

    jest.spyOn(web3, 'createWeb3').mockImplementation(() => mockBrowserProvider)
    jest.spyOn(web3, 'getWeb3ReadOnly').mockReturnValue({} as unknown as JsonRpcProvider)

    setSafeSDK(mockSafeSDK)

    jest.spyOn(txEvents, 'txDispatch')

    // Initialize store for tests that need it (e.g., dispatchBatchExecutionRelay)
    const { makeStore, setStoreInstance } = require('@/store')
    const testStore = makeStore({}, { skipBroadcast: true })
    setStoreInstance(testStore)
  })

  beforeEach(() => {
    jest.clearAllMocks()
  })

  describe('createTx', () => {
    it('should create a tx', async () => {
      const txParams = {
        to: '0x123',
        value: '1',
        data: '0x0',
        safeTxGas: '60000',
      }
      await createTx(txParams)

      const safeTransactionData = {
        to: '0x123',
        value: '1',
        data: '0x0',
        safeTxGas: '60000',
      }
      expect(mockSafeSDK.createTransaction).toHaveBeenCalledWith({ transactions: [{ ...safeTransactionData }] })
    })

    it('should create a tx with a given nonce', async () => {
      const txParams = {
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 100,
      }
      await createTx(txParams, 18)

      const safeTransactionData = {
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 18,
      }
      expect(mockSafeSDK.createTransaction).toHaveBeenCalledWith({ transactions: [{ ...safeTransactionData }] })
    })
  })

  describe('createExistingTx', () => {
    it('should create a tx from an existing proposal', async () => {
      const tx = await createExistingTx('4', '0x345')

      expect(extractTxInfo).toHaveBeenCalled()
      expect(mockSafeSDK.createTransaction).toHaveBeenCalled()

      expect(tx).toBeDefined()
      expect(tx.addSignature).toBeDefined()
    })
  })

  describe('createRejectTx', () => {
    it('should create a tx to reject a proposal', async () => {
      const tx = await createRejectTx(1)

      expect(mockSafeSDK.createRejectionTransaction).toHaveBeenCalledWith(1)
      expect(tx).toBeDefined()
      expect(tx.addSignature).toBeDefined()
    })
  })

  describe('dispatchTxProposal', () => {
    it('should NOT dispatch a tx proposal if tx is unsigned', async () => {
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/4/transactions/0x123/propose`, () => {
          return HttpResponse.json({
            txId: '123',
            txInfo: {
              type: 'Custom',
              to: { value: '0x123' },
              dataSize: '100',
              isCancellation: false,
            },
            timestamp: Date.now(),
            txStatus: 'AWAITING_CONFIRMATIONS',
          })
        }),
      )

      const tx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
      })

      const proposedTx = await dispatchTxProposal({ chainId: '4', safeAddress: '0x123', sender: '0x456', safeTx: tx })

      expect(proposedTx).toEqual({
        txId: '123',
        txInfo: expect.any(Object),
        timestamp: expect.any(Number),
        txStatus: 'AWAITING_CONFIRMATIONS',
      })

      expect(txEvents.txDispatch).not.toHaveBeenCalled()
    })

    it('should dispatch a PROPOSED event if tx is signed and has no id', async () => {
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/4/transactions/0x123/propose`, () => {
          return HttpResponse.json({
            txId: '123',
            txInfo: {
              type: 'Custom',
              to: { value: '0x123' },
              dataSize: '100',
              isCancellation: false,
            },
            timestamp: Date.now(),
            txStatus: 'AWAITING_CONFIRMATIONS',
          })
        }),
      )

      const tx = createMockSafeTransaction({
        to: '0x123',
        data: '0x0',
      })
      tx.addSignature(generatePreValidatedSignature('0x1234567890123456789012345678901234567890'))

      const proposedTx = await dispatchTxProposal({ chainId: '4', safeAddress: '0x123', sender: '0x456', safeTx: tx })

      expect(proposedTx.txId).toBe('123')

      expect(txEvents.txDispatch).toHaveBeenCalledWith('PROPOSED', {
        txId: '123',
        nonce: 0,
        signerAddress: undefined,
        chainId: '4',
        safeAddress: '0x123',
      })
    })

    it('should dispatch a SIGNATURE_PROPOSED event if tx has signatures and an id', async () => {
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/4/transactions/0x123/propose`, () => {
          return HttpResponse.json({
            txId: '123',
            txInfo: {
              type: 'Custom',
              to: { value: '0x123' },
              dataSize: '100',
              isCancellation: false,
            },
            timestamp: Date.now(),
            txStatus: 'AWAITING_CONFIRMATIONS',
          })
        }),
      )

      const tx = createMockSafeTransaction({
        to: '0x123',
        data: '0x0',
      })
      tx.addSignature(generatePreValidatedSignature('0x1234567890123456789012345678901234567890'))

      const proposedTx = await dispatchTxProposal({
        chainId: '4',
        safeAddress: '0x123',
        sender: '0x456',
        safeTx: tx,
        txId: '345',
      })

      expect(proposedTx.txId).toBe('123')

      expect(txEvents.txDispatch).toHaveBeenCalledWith('SIGNATURE_PROPOSED', {
        txId: '123',
        signerAddress: '0x456',
        nonce: 0,
        chainId: '4',
        safeAddress: '0x123',
      })
    })

    it('should fail to propose a signature', async () => {
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/4/transactions/0x123/propose`, () => {
          return HttpResponse.json({ message: 'Invalid transaction' }, { status: 400 })
        }),
      )

      const tx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
      })

      await expect(
        dispatchTxProposal({ chainId: '4', safeAddress: '0x123', sender: '0x456', safeTx: tx, txId: '345' }),
      ).rejects.toThrow()

      expect(txEvents.txDispatch).toHaveBeenCalledWith('SIGNATURE_PROPOSE_FAILED', {
        txId: '345',
        error: expect.any(Error),
        chainId: '4',
        safeAddress: '0x123',
      })
    })

    it('should fail to propose a new tx', async () => {
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/4/transactions/0x123/propose`, () => {
          return HttpResponse.json({ message: 'Invalid transaction' }, { status: 400 })
        }),
      )

      const tx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
      })

      await expect(
        dispatchTxProposal({ chainId: '4', safeAddress: '0x123', sender: '0x456', safeTx: tx }),
      ).rejects.toThrow()

      expect(txEvents.txDispatch).toHaveBeenCalledWith('PROPOSE_FAILED', {
        error: expect.any(Error),
      })
    })
  })

  describe('dispatchTxSigning', () => {
    it('should sign a tx', async () => {
      const tx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 1,
      })

      const signedTx = await dispatchTxSigning(tx, MockEip1193Provider, '0x345')

      expect(mockSafeSDK.createTransaction).toHaveBeenCalled()

      expect(mockSafeSDK.signTransaction).toHaveBeenCalledWith(expect.anything(), 'eth_signTypedData')

      expect(signedTx).not.toBe(tx)

      expect(txEvents.txDispatch).not.toHaveBeenCalledWith('SIGN_FAILED', { txId: '0x345', error: new Error('error') })
      expect(txEvents.txDispatch).toHaveBeenCalledWith('SIGNED', { txId: '0x345' })
    })

    it('should only sign with `eth_signTypedData` on older Safes', async () => {
      const tx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 1,
      })

      const signedTx = await dispatchTxSigning(tx, MockEip1193Provider, '0x345')

      expect(mockSafeSDK.createTransaction).toHaveBeenCalledTimes(1)

      expect(mockSafeSDK.signTransaction).toHaveBeenCalledWith(expect.anything(), 'eth_signTypedData')

      expect(signedTx).not.toBe(tx)

      expect(txEvents.txDispatch).not.toHaveBeenCalledWith('SIGN_FAILED', { txId: '0x345', error: new Error('error') })
      expect(txEvents.txDispatch).toHaveBeenCalledWith('SIGNED', { txId: '0x345' })
    })

    it("should only sign with `eth_signTypedData` for unsupported contracts (backend returns `SafeInfo['version']` as `null`)", async () => {
      const tx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 1,
      })

      const signedTx = await dispatchTxSigning(tx, MockEip1193Provider, '0x345')

      expect(mockSafeSDK.createTransaction).toHaveBeenCalledTimes(1)

      expect(mockSafeSDK.signTransaction).toHaveBeenCalledWith(expect.anything(), 'eth_signTypedData')

      expect(signedTx).not.toBe(tx)

      expect(txEvents.txDispatch).not.toHaveBeenCalledWith('SIGN_FAILED', { txId: '0x345', error: new Error('error') })
      expect(txEvents.txDispatch).toHaveBeenCalledWith('SIGNED', { txId: '0x345' })
    })

    it('should throw the non-rejection error if it is the final signing method', async () => {
      ;(mockSafeSDK.signTransaction as jest.Mock).mockImplementationOnce(() =>
        Promise.reject(new Error('failure-specific error')),
      ) // `eth_signTypedData` fails

      const tx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 1,
      })

      let signedTx

      try {
        signedTx = await dispatchTxSigning(tx, MockEip1193Provider, '0x345')
      } catch (error) {
        expect(mockSafeSDK.createTransaction).toHaveBeenCalledTimes(1)

        expect(mockSafeSDK.signTransaction).toHaveBeenCalledWith(expect.anything(), 'eth_signTypedData')

        expect(signedTx).not.toBe(tx)

        expect((error as Error).message).toBe('failure-specific error')

        expect(txEvents.txDispatch).toHaveBeenCalledWith('SIGN_FAILED', {
          txId: '0x345',
          error,
        })
        expect(txEvents.txDispatch).not.toHaveBeenCalledWith('SIGNED', { txId: '0x345' })
      }
    })
  })

  describe('dispatchTxExecution', () => {
    it('should execute a tx', async () => {
      const simpleTxWatcherInstance = SimpleTxWatcher.getInstance()
      let watchTxHashSpy = jest.spyOn(simpleTxWatcherInstance, 'watchTxHash')
      watchTxHashSpy.mockImplementation(() => Promise.resolve({ status: 1 } as TransactionReceipt))

      const txId = 'tx_id_123'
      const safeAddress = toBeHex('0x123', 20)

      const safeTx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 1,
      })

      await dispatchTxExecution(
        '1',
        safeTx,
        { nonce: 1 },
        txId,
        MockEip1193Provider,
        SIGNER_ADDRESS,
        safeAddress,
        false,
      )

      expect(mockSafeSDK.executeTransaction).toHaveBeenCalled()
      expect(txEvents.txDispatch).toHaveBeenCalledWith('EXECUTING', {
        txId,
        nonce: 1,
        chainId: '1',
        safeAddress,
      })
      expect(txEvents.txDispatch).toHaveBeenCalledWith('PROCESSING', {
        nonce: 1,
        txId,
        signerAddress: SIGNER_ADDRESS,
        signerNonce: 1,
        txHash: TX_HASH,
        gasLimit: undefined,
        txType: 'SafeTx',
        chainId: '1',
        safeAddress,
      })
    })

    it('should fail executing a tx', async () => {
      jest.spyOn(mockSafeSDK, 'executeTransaction').mockImplementationOnce(() => Promise.reject(new Error('error')))

      const txId = 'tx_id_123'
      const safeAddress = toBeHex('0x123', 20)

      const safeTx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 1,
      })

      await expect(
        dispatchTxExecution('1', safeTx, {}, txId, MockEip1193Provider, '5', safeAddress, false),
      ).rejects.toThrow('error')

      expect(mockSafeSDK.executeTransaction).toHaveBeenCalled()
      expect(txEvents.txDispatch).toHaveBeenCalledWith('FAILED', {
        txId,
        error: new Error('error'),
        nonce: 1,
        chainId: '1',
        safeAddress,
      })
    })

    it('should revert a tx', async () => {
      const simpleTxWatcherInstance = SimpleTxWatcher.getInstance()
      let watchTxHashSpy = jest.spyOn(simpleTxWatcherInstance, 'watchTxHash')
      watchTxHashSpy.mockImplementation(() => Promise.resolve({ status: 0 } as TransactionReceipt))
      const txId = 'tx_id_123'

      const safeTx = await createTx({
        to: '0x123',
        value: '1',
        data: '0x0',
        nonce: 1,
      })

      await dispatchTxExecution('1', safeTx, { nonce: 1 }, txId, MockEip1193Provider, SIGNER_ADDRESS, '0x123', false)

      expect(mockSafeSDK.executeTransaction).toHaveBeenCalled()
      expect(txEvents.txDispatch).toHaveBeenCalledWith('EXECUTING', {
        txId,
        nonce: 1,
        chainId: '1',
        safeAddress: '0x123',
      })
      expect(txEvents.txDispatch).toHaveBeenCalledWith('PROCESSING', {
        nonce: 1,
        txId,
        signerAddress: SIGNER_ADDRESS,
        signerNonce: 1,
        txHash: TX_HASH,
        txType: 'SafeTx',
        gasLimit: undefined,
        chainId: '1',
        safeAddress: '0x123',
      })
    })
  })

  describe('dispatchTxRelay', () => {
    const safe = {
      address: { value: '0x0000000000000000000000000000000000000123' },
      chainId: '84532',
      nonce: 7,
      threshold: 2,
      owners: [],
      implementation: { value: '0x0000000000000000000000000000000000000456' },
      implementationVersionState: 'UP_TO_DATE',
    } as SafeState

    const makeTx = (overrides: Partial<SafeTransactionData> = {}) => {
      const tx = createMockSafeTransaction({ to: '0x1', data: '0x1234' })
      Object.assign(tx.data, {
        nonce: 7,
        safeTxGas: '50000',
        baseGas: '70000',
        gasPrice: '0',
        gasToken: '0x0000000000000000000000000000000000000000',
        refundReceiver: '0x0000000000000000000000000000000000000000',
        ...overrides,
      })
      tx.addSignature(generatePreValidatedSignature(SIGNER_ADDRESS))
      return tx
    }

    const makeChain = (features: FEATURES[] = []): Chain => chainBuilder().with({ chainId: '84532', features }).build()

    const mockRelayContract = (encoded = '0x1234') => {
      const encode = jest.fn(() => encoded)
      jest
        .spyOn(safeContracts, 'getReadOnlyCurrentGnosisSafeContract')
        .mockResolvedValue({ encode } as unknown as Awaited<
          ReturnType<typeof safeContracts.getReadOnlyCurrentGnosisSafeContract>
        >)
      return encode
    }

    beforeEach(() => {
      server.use(http.post(`${GATEWAY_URL}/v1/chains/84532/relay`, () => HttpResponse.json({ taskId: 'task-1' })))
    })

    it('preserves every Safe-pays fee field and signature in the encoded relay call', async () => {
      const tx = makeTx({
        safeTxGas: '51000',
        baseGas: '71000',
        gasPrice: '1',
        gasToken: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
        refundReceiver: '0x798D0d04E1c52020d298b6246D9A87ceb4C08b36',
      })
      const encode = mockRelayContract()

      await dispatchTxRelay(tx, safe, 'tx-1', makeChain([FEATURES.PAY_FROM_SAFE]), '90000')

      expect(encode).toHaveBeenCalledWith('execTransaction', [
        tx.data.to,
        tx.data.value,
        tx.data.data,
        tx.data.operation,
        tx.data.safeTxGas,
        tx.data.baseGas,
        tx.data.gasPrice,
        tx.data.gasToken,
        tx.data.refundReceiver,
        tx.encodedSignatures(),
      ])
    })

    it.each(['0x036CbD53842c5426634e7929541eC2318f3dCF7e', '0x1111111111111111111111111111111111111111'])(
      'marks gateway-accepted token %s as Safe-pays without a frontend allowlist',
      async (gasToken) => {
        const tx = makeTx({
          gasPrice: '1',
          gasToken,
          refundReceiver: '0x798D0d04E1c52020d298b6246D9A87ceb4C08b36',
        })
        mockRelayContract()

        await dispatchTxRelay(tx, safe, 'tx-2', makeChain([FEATURES.PAY_FROM_SAFE]))

        expect(txEvents.txDispatch).toHaveBeenCalledWith(
          'RELAYING',
          expect.objectContaining({
            txId: 'tx-2',
            isSafePays: true,
          }),
        )
      },
    )

    it('does not start monitoring a token refund rejected by the gateway', async () => {
      server.use(http.post(`${GATEWAY_URL}/v1/chains/84532/relay`, () => new HttpResponse(null, { status: 422 })))
      mockRelayContract()
      const tx = makeTx({ gasPrice: '1', gasToken: '0x1111111111111111111111111111111111111111' })

      await expect(dispatchTxRelay(tx, safe, 'rejected', makeChain([FEATURES.PAY_FROM_SAFE]))).rejects.toBeDefined()

      expect(txEvents.txDispatch).not.toHaveBeenCalledWith('RELAYING', expect.anything())
    })

    it.each([
      ['zero fee', makeTx(), makeChain([FEATURES.PAY_FROM_SAFE])],
      [
        'unsupported feature',
        makeTx({ gasPrice: '1', gasToken: '0x036CbD53842c5426634e7929541eC2318f3dCF7e' }),
        makeChain(),
      ],
    ])('does not mark %s as Safe-pays', async (_label, tx, chain) => {
      mockRelayContract()

      await dispatchTxRelay(tx, safe, `tx-${_label}`, chain)

      expect(txEvents.txDispatch).toHaveBeenCalledWith('RELAYING', expect.not.objectContaining({ isSafePays: true }))
    })
  })

  describe('dispatchBatchExecution', () => {
    const multiSendContract = {
      encode: jest.fn(() => '0xfefe'),
      getAddress: () => zeroPadValue('0x1234', 20),
    } as unknown as MultiSendCallOnlyContractImplementationType

    const mockSigner = () => {
      const sendTransaction = jest.fn(() => Promise.resolve({ hash: '0xbatch' }))
      const signerSpy = jest
        .spyOn(sdk, 'getUncheckedSigner')
        .mockResolvedValue({ sendTransaction } as unknown as Awaited<ReturnType<typeof sdk.getUncheckedSigner>>)
      return { sendTransaction, signerSpy }
    }

    afterEach(() => {
      jest.mocked(txEvents.txDispatch).mockClear()
    })

    it('sends the wallet nonce it is given', async () => {
      const { sendTransaction, signerSpy } = mockSigner()

      await dispatchBatchExecution(
        [{ txId: 'multisig_0x01' }],
        multiSendContract,
        '0x12',
        MockEip1193Provider,
        '5',
        SIGNER_ADDRESS,
        toBeHex('0x567', 20),
        { nonce: 9 },
        2,
      )

      expect(sendTransaction).toHaveBeenCalledWith(expect.objectContaining({ data: '0xfefe', nonce: 9 }))
      signerSpy.mockRestore()
    })

    it('lets the wallet pick its nonce when none is given', async () => {
      const { sendTransaction, signerSpy } = mockSigner()
      const nonceSpy = jest.spyOn(web3, 'getUserNonce').mockResolvedValue(4)

      await expect(
        dispatchBatchExecution(
          [{ txId: 'private_0x01' }, { txId: 'private_0x02' }],
          multiSendContract,
          '0x12',
          MockEip1193Provider,
          '5',
          SIGNER_ADDRESS,
          toBeHex('0x567', 20),
          {},
          2,
        ),
      ).resolves.toBe('0xbatch')

      expect(sendTransaction).toHaveBeenCalledWith(expect.not.objectContaining({ nonce: expect.anything() }))
      expect(txEvents.txDispatch).toHaveBeenCalledWith(
        'PROCESSING',
        expect.objectContaining({ txId: 'private_0x02', txHash: '0xbatch', signerNonce: 4 }),
      )
      signerSpy.mockRestore()
      nonceSpy.mockRestore()
    })
  })

  describe('dispatchBatchExecutionRelay', () => {
    it('should relay a batch execution', async () => {
      const mockMultisendAddress = zeroPadValue('0x1234', 20)
      const safeAddress = toBeHex('0x567', 20)

      const txDetails1 = {
        txId: 'multisig_0x01',
        detailedExecutionInfo: {
          type: 'MULTISIG',
        },
      } as TransactionDetails

      const txDetails2 = {
        txId: 'multisig_0x02',
        detailedExecutionInfo: {
          type: 'MULTISIG',
        },
      } as TransactionDetails

      const txs = [txDetails1, txDetails2]

      const expectedData = '0xfefe'

      const multisendContractMock = {
        encode: jest.fn(() => expectedData),
        getAddress: () => mockMultisendAddress,
      } as unknown as MultiSendCallOnlyContractImplementationType

      jest
        .spyOn(safeContracts, 'getReadOnlyMultiSendCallOnlyContract')
        .mockImplementation(() => multisendContractMock as any)

      const mockTaskId = '0xdead1'

      // Setup MSW handler for relay endpoint
      server.use(
        http.post(`${GATEWAY_URL}/v1/chains/5/relay`, () => {
          return HttpResponse.json({ taskId: mockTaskId })
        }),
      )

      await dispatchBatchExecutionRelay(txs, multisendContractMock, '0x1234', '5', safeAddress, '1.3.0')

      expect(txEvents.txDispatch).toHaveBeenCalledWith('RELAYING', {
        txId: 'multisig_0x01',
        groupKey: '0x1234',
        taskId: mockTaskId,
        chainId: '5',
        safeAddress,
      })
      expect(txEvents.txDispatch).toHaveBeenCalledWith('RELAYING', {
        txId: 'multisig_0x02',
        groupKey: '0x1234',
        taskId: mockTaskId,
        chainId: '5',
        safeAddress,
      })
    })
  })
})
