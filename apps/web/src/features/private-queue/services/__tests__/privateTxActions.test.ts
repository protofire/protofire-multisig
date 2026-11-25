import { Wallet, type Eip1193Provider } from 'ethers'
import type Safe from '@safe-global/protocol-kit'
import { EthSafeSignature, EthSafeTransaction } from '@safe-global/protocol-kit'
import { calculateSafeTransactionHash } from '@safe-global/protocol-kit/dist/src/utils'
import type { SafeTransaction, SafeTransactionData } from '@safe-global/types-kit'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import * as txSender from '@/services/tx/tx-sender'
import { fakerChecksummedAddress } from '@/tests/test-utils'
import {
  buildSafeTxFromRecord,
  executePrivateTx,
  isRecordSignedBy,
  recordFromSafeTx,
  recordToPayload,
  signPrivateTx,
} from '../privateTxActions'

const TEST_KEY = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80'
const OTHER_KEY = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'
const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const CHAIN_ID = '1'
const SAFE_VERSION = '1.4.1'

const owner = new Wallet(TEST_KEY)
const other = new Wallet(OTHER_KEY)
const safeAddress = fakerChecksummedAddress()
const provider = {} as Eip1193Provider

const buildTxData = (overrides: Partial<SafeTransactionData> = {}): SafeTransactionData => ({
  to: fakerChecksummedAddress(),
  value: '1000',
  data: '0x',
  operation: 0,
  safeTxGas: '0',
  baseGas: '0',
  gasPrice: '0',
  gasToken: ZERO_ADDRESS,
  refundReceiver: ZERO_ADDRESS,
  nonce: 3,
  ...overrides,
})

const hashOf = (data: SafeTransactionData) =>
  calculateSafeTransactionHash(safeAddress, data, SAFE_VERSION, BigInt(CHAIN_ID))

const signWith = (wallet: Wallet, safeTx: SafeTransaction): SafeTransaction => {
  const signature = wallet.signingKey.sign(hashOf(safeTx.data)).serialized
  safeTx.addSignature(new EthSafeSignature(wallet.address, signature))
  return safeTx
}

const buildSignedTx = (overrides: Partial<SafeTransactionData> = {}) =>
  signWith(owner, new EthSafeTransaction(buildTxData(overrides)))

const buildRecord = (safeTx = buildSignedTx()) =>
  recordFromSafeTx({ safeTx, chainId: CHAIN_ID, safeAddress, safeVersion: SAFE_VERSION })

describe('privateTxActions', () => {
  beforeEach(() => {
    const mockSdk = {
      createTransaction: jest.fn(
        async ({ transactions }: { transactions: SafeTransactionData[] }) => new EthSafeTransaction(transactions[0]),
      ),
      getTransactionHash: jest.fn(async (safeTx: SafeTransaction) => hashOf(safeTx.data)),
    }
    setSafeSDK(mockSdk as unknown as Safe)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    setSafeSDK(undefined)
  })

  describe('recordFromSafeTx', () => {
    it('stores lowercase signers and the lowercase safeTxHash', () => {
      const safeTx = buildSignedTx()
      const record = buildRecord(safeTx)

      expect(record.safeTxHash).toBe(hashOf(safeTx.data).toLowerCase())
      expect(Object.keys(record.signatures)).toEqual([owner.address.toLowerCase()])
      expect(record.signatures[owner.address.toLowerCase()]).toBe(
        safeTx.signatures.get(owner.address.toLowerCase())?.data,
      )
      expect(record).toEqual(
        expect.objectContaining({
          chainId: CHAIN_ID,
          safeAddress,
          safeVersion: SAFE_VERSION,
          createdAt: expect.any(Number),
        }),
      )
    })

    it('normalizes amounts to decimal strings', () => {
      const record = buildRecord(buildSignedTx({ value: '0x10', safeTxGas: '0x0' }))

      expect(record.tx.value).toBe('16')
      expect(record.tx.safeTxGas).toBe('0')
    })

    it('strips the L2 suffix from the Safe version', () => {
      const record = recordFromSafeTx({
        safeTx: buildSignedTx(),
        chainId: CHAIN_ID,
        safeAddress,
        safeVersion: `${SAFE_VERSION}+L2`,
      })

      expect(record.safeVersion).toBe(SAFE_VERSION)
    })
  })

  describe('recordToPayload', () => {
    it('maps the record to a v1 link payload', () => {
      const record = buildRecord()

      expect(recordToPayload(record)).toEqual({
        v: 1,
        chainId: CHAIN_ID,
        safe: safeAddress,
        safeVersion: SAFE_VERSION,
        tx: record.tx,
        signatures: [{ signer: owner.address.toLowerCase(), data: record.signatures[owner.address.toLowerCase()] }],
      })
    })
  })

  describe('isRecordSignedBy', () => {
    it('accepts a signature of the given signer', () => {
      expect(isRecordSignedBy(buildRecord(), owner.address)).toBe(true)
    })

    it('rejects a missing or foreign signature', () => {
      const record = buildRecord()

      expect(isRecordSignedBy(record, other.address)).toBe(false)
      expect(
        isRecordSignedBy(
          { ...record, signatures: { [other.address.toLowerCase()]: record.signatures[owner.address.toLowerCase()] } },
          other.address,
        ),
      ).toBe(false)
    })
  })

  describe('buildSafeTxFromRecord', () => {
    it('rebuilds the transaction with its signatures', async () => {
      const record = buildRecord()

      const safeTx = await buildSafeTxFromRecord(record)

      expect(safeTx.data).toEqual(expect.objectContaining({ to: record.tx.to, value: '1000', nonce: 3 }))
      expect(safeTx.signatures.get(owner.address.toLowerCase())?.data).toBe(
        record.signatures[owner.address.toLowerCase()],
      )
    })

    it('rejects a record whose transaction does not match its hash', async () => {
      const record = buildRecord()

      await expect(buildSafeTxFromRecord({ ...record, tx: { ...record.tx, value: '2000' } })).rejects.toThrow(
        'Private transaction hash mismatch',
      )
    })
  })

  describe('signPrivateTx', () => {
    it('signs off-chain without a txId', async () => {
      const safeTx = new EthSafeTransaction(buildTxData())
      const signedTx = signWith(owner, new EthSafeTransaction(safeTx.data))
      const signSpy = jest.spyOn(txSender, 'dispatchTxSigning').mockResolvedValue(signedTx)

      await expect(signPrivateTx({ safeTx, provider })).resolves.toBe(signedTx)

      expect(signSpy).toHaveBeenCalledTimes(1)
      expect(signSpy.mock.calls[0][0]).toBe(safeTx)
      expect(signSpy.mock.calls[0][1]).toBe(provider)
      expect(signSpy.mock.calls[0][2]).toBeUndefined()
    })
  })

  describe('executePrivateTx', () => {
    it('executes the rebuilt transaction under its private tx id', async () => {
      const record = buildRecord()
      const executeSpy = jest.spyOn(txSender, 'dispatchTxExecution').mockResolvedValue('0xexecuted')

      await expect(executePrivateTx({ record, provider, signerAddress: owner.address })).resolves.toBe('0xexecuted')

      const [chainId, safeTx, txOptions, txId, usedProvider, signerAddress, usedSafe, isSmartAccount] =
        executeSpy.mock.calls[0]
      expect(chainId).toBe(CHAIN_ID)
      expect(safeTx.signatures.get(owner.address.toLowerCase())?.data).toBe(
        record.signatures[owner.address.toLowerCase()],
      )
      expect(txOptions).toEqual({})
      expect(txId).toBe(`private_${safeAddress}_${record.safeTxHash}`)
      expect(usedProvider).toBe(provider)
      expect(signerAddress).toBe(owner.address)
      expect(usedSafe).toBe(safeAddress)
      expect(isSmartAccount).toBe(false)
    })

    it('does not execute a tampered record', async () => {
      const record = buildRecord()
      const executeSpy = jest.spyOn(txSender, 'dispatchTxExecution').mockResolvedValue('0xexecuted')

      await expect(
        executePrivateTx({
          record: { ...record, tx: { ...record.tx, value: '2000' } },
          provider,
          signerAddress: owner.address,
        }),
      ).rejects.toThrow('Private transaction hash mismatch')
      expect(executeSpy).not.toHaveBeenCalled()
    })
  })
})
