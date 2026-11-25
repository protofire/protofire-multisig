import { Interface, Wallet, getAddress, type Eip1193Provider } from 'ethers'
import type Safe from '@safe-global/protocol-kit'
import { EthSafeTransaction, type MultiSendCallOnlyContractImplementationType } from '@safe-global/protocol-kit'
import { decodeMultiSendData, encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { getMultiSendCallOnlyDeployments, getSafeSingletonDeployment } from '@safe-global/safe-deployments'
import type { SafeTransaction, SafeTransactionData } from '@safe-global/types-kit'
import { setSafeSDK } from '@/hooks/coreSDK/safeCoreSDK'
import * as safeContracts from '@/services/contracts/safeContracts'
import * as txSender from '@/services/tx/tx-sender'
import { buildPrivateTxData, buildSignedPayload, payloadToRecord } from '../../testing/signedPayload'
import type { PrivateSafeTxData, PrivateTxRecord } from '../../types'
import { computeSafeTxHash, recoverSafeSigner } from '../verifyPrivateTx'
import { executePrivateTxBatch, getBulkExecutableRecords, matchFrozenRun } from '../bulkExecution'

const OWNER_A = new Wallet('0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80')
const OWNER_B = new Wallet('0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d')
const STRANGER = new Wallet('0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a')
const SAFE = '0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6'
const OTHER = getAddress('0x2222222222222222222222222222222222222222')
const CHAIN_ID = '1'
const VERSION = '1.4.1'
const EXEC_HASH = `0x${'ab'.repeat(32)}`

const MULTI_SEND_CALL_ONLY = getAddress(
  getMultiSendCallOnlyDeployments({ version: VERSION, network: CHAIN_ID })!.networkAddresses[CHAIN_ID] as string,
)
const MULTI_SEND = new Interface(['function multiSend(bytes transactions)'])
const SAFE_INTERFACE = new Interface(getSafeSingletonDeployment({ version: VERSION })!.abi)

const MODULE = getAddress('0x3333333333333333333333333333333333333333')
const GUARD = getAddress('0x4444444444444444444444444444444444444444')
const ERC20_TRANSFER_DATA =
  '0xa9059cbb000000000000000000000000111111111111111111111111111111111111111100000000000000000000000000000000000000000000000000000000000003e8'

const SAFE_STATE = {
  owners: [{ value: OWNER_A.address }, { value: OWNER_B.address }],
  threshold: 2,
  nonce: 3,
  version: VERSION,
  modules: [{ value: MODULE }],
  guard: { value: GUARD },
}

const signedRecord = (
  nonce: number,
  {
    signers = [OWNER_A, OWNER_B],
    safeVersion = VERSION,
    ...tx
  }: Partial<PrivateSafeTxData> & {
    signers?: Wallet[]
    safeVersion?: string
  } = {},
): PrivateTxRecord =>
  payloadToRecord(
    buildSignedPayload({
      chainId: CHAIN_ID,
      safe: SAFE,
      safeVersion,
      tx: buildPrivateTxData({ nonce, value: String(1000 + nonce), ...tx }),
      signers,
    }),
  )

const officialBatch = (nonce: number): PrivateTxRecord =>
  signedRecord(nonce, {
    to: MULTI_SEND_CALL_ONLY,
    operation: 1,
    value: '0',
    data: MULTI_SEND.encodeFunctionData('multiSend', [
      encodeMultiSendData([{ to: OTHER, value: '1', data: '0x', operation: 0 }]),
    ]),
  })

const select = (
  records: PrivateTxRecord[],
  { historySafeTxHashes = [] as string[], publicQueuedNonces = [] as number[] } = {},
) =>
  getBulkExecutableRecords({
    records,
    safeState: SAFE_STATE,
    chainId: CHAIN_ID,
    safeAddress: SAFE,
    historySafeTxHashes,
    publicQueuedNonces,
  }).map((record) => record.tx.nonce)

describe('getBulkExecutableRecords', () => {
  it('takes consecutive signed transactions from the on-chain nonce', () => {
    expect(select([signedRecord(5), signedRecord(3), signedRecord(4)])).toEqual([3, 4, 5])
  })

  it('keeps only the valid signatures', () => {
    const run = getBulkExecutableRecords({
      records: [signedRecord(3, { signers: [OWNER_A, OWNER_B, STRANGER] }), signedRecord(4)],
      safeState: SAFE_STATE,
      chainId: CHAIN_ID,
      safeAddress: SAFE,
      historySafeTxHashes: [],
      publicQueuedNonces: [],
    })

    expect(Object.keys(run[0].signatures).sort()).toEqual(
      [OWNER_A.address.toLowerCase(), OWNER_B.address.toLowerCase()].sort(),
    )
  })

  it('stops at a nonce gap', () => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(6)])).toEqual([3, 4])
  })

  it('does not start before the on-chain nonce', () => {
    expect(select([signedRecord(4), signedRecord(5)])).toEqual([])
  })

  it('stops before a nonce with two candidates', () => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(5), signedRecord(5, { to: OTHER })])).toEqual([3, 4])
    expect(select([signedRecord(3), signedRecord(3, { to: OTHER }), signedRecord(4)])).toEqual([])
  })

  it('stops at a nonce shared with another record, even one that cannot be executed', () => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(4, { to: OTHER, signers: [OWNER_A] })])).toEqual([])
    expect(
      select([signedRecord(3), signedRecord(4), signedRecord(5), signedRecord(5, { to: OTHER, signers: [OWNER_A] })]),
    ).toEqual([3, 4])
  })

  it('does not start at a nonce whose other record has a pending execution', () => {
    const pendingRejection = { ...signedRecord(3, { to: SAFE, value: '0' }), executionTxHash: EXEC_HASH }

    expect(select([signedRecord(3), pendingRejection, signedRecord(4)])).toEqual([])
  })

  it('stops at a nonce whose other record has a pending execution', () => {
    const pending = { ...signedRecord(5, { to: OTHER }), executionTxHash: EXEC_HASH }

    expect(select([signedRecord(3), signedRecord(4), signedRecord(5), pending])).toEqual([3, 4])
  })

  it('ignores records found in the history when grouping by nonce', () => {
    const executed = signedRecord(4, { to: OTHER })

    expect(
      select([signedRecord(3), signedRecord(4), executed], { historySafeTxHashes: [executed.safeTxHash] }),
    ).toEqual([3, 4])
  })

  it('stops at a nonce that also has a public queued transaction', () => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(5)], { publicQueuedNonces: [5] })).toEqual([3, 4])
    expect(select([signedRecord(3), signedRecord(4)], { publicQueuedNonces: [3] })).toEqual([])
  })

  it('stops before a transaction without enough valid signatures', () => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(5, { signers: [OWNER_A, STRANGER] })])).toEqual([
      3, 4,
    ])
  })

  it('stops before a transaction already submitted or found in the history', () => {
    const submitted = { ...signedRecord(5), executionTxHash: EXEC_HASH }
    expect(select([signedRecord(3), signedRecord(4), submitted])).toEqual([3, 4])

    const inHistory = signedRecord(5)
    expect(
      select([signedRecord(3), signedRecord(4), inHistory], { historySafeTxHashes: [inHistory.safeTxHash] }),
    ).toEqual([3, 4])
  })

  it('stops before a transaction signed for another Safe version', () => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(5, { safeVersion: '1.3.0' })])).toEqual([3, 4])
  })

  it('stops before an untrusted delegate call', () => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(5, { operation: 1, to: OTHER })])).toEqual([3, 4])
  })

  it.each([
    ['a safeTxGas', { safeTxGas: '1' }],
    ['a gasPrice', { gasPrice: '1' }],
    ['a baseGas', { baseGas: '1' }],
    ['a refund receiver', { refundReceiver: OTHER }],
    ['decoded data that does not match the calldata', { data: `${ERC20_TRANSFER_DATA}00`, value: '0' }],
    ['a batch outside an official MultiSend', { data: officialBatch(0).tx.data, value: '0' }],
  ])('stops before a transaction with %s', (_, tx) => {
    expect(select([signedRecord(3), signedRecord(4), signedRecord(5, tx)])).toEqual([3, 4])
  })

  it('includes a call to an enabled module or the guard and ends the run with it', () => {
    expect(select([signedRecord(3), signedRecord(4, { to: MODULE }), signedRecord(5)])).toEqual([3, 4])
    expect(select([signedRecord(3), signedRecord(4, { to: GUARD.toLowerCase() }), signedRecord(5)])).toEqual([3, 4])
  })

  it('includes an official MultiSend batch and ends the run with it', () => {
    expect(select([signedRecord(3), officialBatch(4), signedRecord(5)])).toEqual([3, 4])
  })

  it('includes a call to the Safe itself and ends the run with it', () => {
    expect(select([signedRecord(3), signedRecord(4, { to: SAFE, value: '0' }), signedRecord(5)])).toEqual([3, 4])
    expect(select([signedRecord(3, { to: SAFE.toLowerCase(), value: '0' }), signedRecord(4), signedRecord(5)])).toEqual(
      [],
    )
  })

  it('returns nothing for a Safe older than 1.3.0, where a failed step does not revert the batch', () => {
    const legacyRecord = (nonce: number) => signedRecord(nonce, { safeVersion: '1.2.0' })
    const run = getBulkExecutableRecords({
      records: [legacyRecord(3), legacyRecord(4)],
      safeState: { ...SAFE_STATE, version: '1.2.0' },
      chainId: CHAIN_ID,
      safeAddress: SAFE,
      historySafeTxHashes: [],
      publicQueuedNonces: [],
    })

    expect(run).toEqual([])
  })

  it('returns nothing for a single transaction', () => {
    expect(select([signedRecord(3)])).toEqual([])
  })

  it('ignores records of another Safe or chain', () => {
    const otherSafe = { ...signedRecord(4), safeAddress: OTHER }
    const otherChain = { ...signedRecord(4), chainId: '5' }

    expect(select([signedRecord(3), otherSafe])).toEqual([])
    expect(select([signedRecord(3), otherChain])).toEqual([])
  })
})

describe('matchFrozenRun', () => {
  const [first, second, third] = [3, 4, 5].map((nonce) => signedRecord(nonce))

  it('returns the live records of an unchanged or longer run', () => {
    const refreshed = { ...second, signatures: { [OWNER_A.address.toLowerCase()]: '0x01' } }

    expect(matchFrozenRun([first, second], [first, refreshed])).toEqual([first, refreshed])
    expect(matchFrozenRun([first, second], [first, second, third])).toEqual([first, second])
  })

  it('rejects a shorter, different or empty run', () => {
    expect(matchFrozenRun([first, second], [first])).toBeUndefined()
    expect(matchFrozenRun([first, second], [first, third])).toBeUndefined()
    expect(matchFrozenRun([first, second], [])).toBeUndefined()
    expect(matchFrozenRun([], [])).toBeUndefined()
  })
})

describe('executePrivateTxBatch', () => {
  const provider = {} as Eip1193Provider
  const multiSendContract = {
    getAddress: () => MULTI_SEND_CALL_ONLY,
  } as unknown as MultiSendCallOnlyContractImplementationType

  const hashOf = (data: SafeTransactionData) =>
    computeSafeTxHash({
      chainId: CHAIN_ID,
      safe: SAFE,
      safeVersion: VERSION,
      tx: { ...data, nonce: Number(data.nonce) } as PrivateSafeTxData,
    })

  beforeEach(() => {
    setSafeSDK({
      createTransaction: async ({ transactions }: { transactions: SafeTransactionData[] }) =>
        new EthSafeTransaction(transactions[0]),
      getTransactionHash: async (tx: SafeTransaction) => hashOf(tx.data),
    } as unknown as Safe)
  })

  afterEach(() => {
    jest.restoreAllMocks()
    setSafeSDK(undefined)
  })

  const execute = (records: PrivateTxRecord[]) =>
    executePrivateTxBatch({
      records,
      provider,
      signerAddress: OWNER_A.address,
      chainId: CHAIN_ID,
      safeAddress: SAFE,
      safeVersion: VERSION,
      threshold: 2,
    })

  const mockDispatch = () => {
    jest.spyOn(safeContracts, 'getReadOnlyMultiSendCallOnlyContract').mockResolvedValue(multiSendContract)
    return jest.spyOn(txSender, 'dispatchBatchExecution').mockResolvedValue(EXEC_HASH)
  }

  it('sends one execTransaction per record to the Safe through MultiSendCallOnly', async () => {
    const dispatchSpy = mockDispatch()
    const records = [signedRecord(3), signedRecord(4, { to: OTHER, data: '0x1234', value: '0' }), signedRecord(5)]

    await expect(execute(records)).resolves.toBe(EXEC_HASH)

    expect(dispatchSpy).toHaveBeenCalledTimes(1)
    const [txs, contract, multiSendTxData, usedProvider, chainId, signerAddress, safeAddress, overrides, nonce] =
      dispatchSpy.mock.calls[0]
    expect(txs).toEqual(records.map(({ safeTxHash }) => ({ txId: `private_${SAFE}_${safeTxHash}` })))
    expect(contract).toBe(multiSendContract)
    expect(usedProvider).toBe(provider)
    expect([chainId, signerAddress, safeAddress]).toEqual([CHAIN_ID, OWNER_A.address, SAFE])
    expect(overrides).toEqual({})
    expect(nonce).toBe(3)

    const calls = decodeMultiSendData(MULTI_SEND.encodeFunctionData('multiSend', [multiSendTxData]))
    expect(calls).toHaveLength(records.length)

    calls.forEach((call, index) => {
      const record = records[index]
      expect(getAddress(call.to)).toBe(SAFE)
      expect(call.value).toBe('0')
      expect(call.operation).toBe(0)

      const decoded = SAFE_INTERFACE.decodeFunctionData('execTransaction', call.data)
      const tx: PrivateSafeTxData = {
        to: decoded[0],
        value: decoded[1].toString(),
        data: decoded[2],
        operation: Number(decoded[3]) === 1 ? 1 : 0,
        safeTxGas: decoded[4].toString(),
        baseGas: decoded[5].toString(),
        gasPrice: decoded[6].toString(),
        gasToken: decoded[7],
        refundReceiver: decoded[8],
        nonce: record.tx.nonce,
      }
      expect(computeSafeTxHash({ chainId: CHAIN_ID, safe: SAFE, safeVersion: VERSION, tx })).toBe(record.safeTxHash)

      const signatures: string = decoded[9]
      const chunks = signatures.slice(2).match(/.{130}/g) ?? []
      expect(signatures.length).toBe(2 + 130 * 2)
      const signers = chunks.map((chunk) => recoverSafeSigner(record.safeTxHash, `0x${chunk}`)?.toLowerCase())
      expect(signers).toEqual([OWNER_A.address, OWNER_B.address].map((owner) => owner.toLowerCase()).sort())
      chunks.forEach((chunk) => expect(['1b', '1c']).toContain(chunk.slice(-2)))
    })
  })

  it('refuses a transaction without enough signatures', async () => {
    const dispatchSpy = mockDispatch()

    await expect(execute([signedRecord(3), signedRecord(4, { signers: [OWNER_A] })])).rejects.toThrow()
    expect(dispatchSpy).not.toHaveBeenCalled()
  })

  it('refuses non-consecutive nonces', async () => {
    const dispatchSpy = mockDispatch()

    await expect(execute([signedRecord(3), signedRecord(5)])).rejects.toThrow()
    await expect(execute([signedRecord(4), signedRecord(3)])).rejects.toThrow()
    expect(dispatchSpy).not.toHaveBeenCalled()
  })

  it('refuses a record whose transaction does not match its hash', async () => {
    const dispatchSpy = mockDispatch()
    const tampered = { ...signedRecord(4), tx: { ...signedRecord(4).tx, value: '1' } }

    await expect(execute([signedRecord(3), tampered])).rejects.toThrow('Private transaction hash mismatch')
    expect(dispatchSpy).not.toHaveBeenCalled()
  })
})
