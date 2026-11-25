import { Interface, getAddress } from 'ethers'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { EthSafeTransaction } from '@safe-global/protocol-kit'
import { OperationType, type SafeTransactionData } from '@safe-global/types-kit'
import { Operation } from '@safe-global/store/gateway/types'
import { SafeAppsName } from '@/config/constants'
import { canAddToDraftBatch, decodeDraftBatchCalls, safeTxToBatchCalls } from '../draftBatch'

const iface = new Interface(['function transfer(address to, uint256 value)', 'function multiSend(bytes transactions)'])

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const TOKEN = getAddress('0x6b175474e89094c44da98b954eedeac495271d0f')
const MULTI_SEND = getAddress('0x40a2accbd92bca938b02010e17a5b8929b49130d')
const RECIPIENT_A = getAddress('0x1111111111111111111111111111111111111111')
const RECIPIENT_B = getAddress('0x2222222222222222222222222222222222222222')

const transferData = (to: string, value: bigint) => iface.encodeFunctionData('transfer', [to, value])

const multiSendData = (txs: Array<{ to: string; value: string; data: string; operation: 0 | 1 }>) =>
  iface.encodeFunctionData('multiSend', [encodeMultiSendData(txs)])

const buildSafeTx = (overrides: Partial<SafeTransactionData> = {}) =>
  new EthSafeTransaction({
    to: TOKEN,
    value: '0',
    data: transferData(RECIPIENT_A, 5n),
    operation: OperationType.Call,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: ZERO_ADDRESS,
    refundReceiver: ZERO_ADDRESS,
    nonce: 3,
    ...overrides,
  })

describe('safeTxToBatchCalls', () => {
  it('turns a single transaction into one call item', () => {
    const data = transferData(RECIPIENT_A, 5n)

    expect(safeTxToBatchCalls({ to: TOKEN, value: '0', data })).toEqual([
      { to: TOKEN, value: '0', data, operation: OperationType.Call },
    ])
  })

  it('splits MultiSend calldata into call items', () => {
    const transfer = transferData(RECIPIENT_B, 7n)
    const data = multiSendData([
      { to: RECIPIENT_A, value: '1000', data: '0x', operation: 0 },
      { to: TOKEN, value: '0', data: transfer, operation: 1 },
    ])

    expect(safeTxToBatchCalls({ to: MULTI_SEND, value: '0', data })).toEqual([
      { to: RECIPIENT_A, value: '1000', data: '0x', operation: OperationType.Call },
      { to: TOKEN, value: '0', data: transfer, operation: OperationType.Call },
    ])
  })
})

describe('canAddToDraftBatch', () => {
  it('accepts a call', () => {
    expect(canAddToDraftBatch(buildSafeTx())).toBe(true)
  })

  it('rejects a delegate call that is not a Transaction Builder MultiSend', () => {
    const multiSend = multiSendData([{ to: RECIPIENT_A, value: '1', data: '0x', operation: 0 }])

    expect(canAddToDraftBatch(buildSafeTx({ operation: OperationType.DelegateCall }))).toBe(false)
    expect(canAddToDraftBatch(buildSafeTx({ operation: OperationType.DelegateCall, data: multiSend }))).toBe(false)
    expect(canAddToDraftBatch(buildSafeTx({ operation: OperationType.DelegateCall }), 'Other app')).toBe(false)
  })

  it('accepts a MultiSend delegate call created by the Transaction Builder', () => {
    const data = multiSendData([{ to: RECIPIENT_A, value: '1', data: '0x', operation: 0 }])

    expect(
      canAddToDraftBatch(
        buildSafeTx({ to: MULTI_SEND, operation: OperationType.DelegateCall, data }),
        SafeAppsName.TRANSACTION_BUILDER,
      ),
    ).toBe(true)
  })

  it('rejects a transaction where the Safe pays the fees', () => {
    expect(canAddToDraftBatch(buildSafeTx({ gasPrice: '1', gasToken: TOKEN }))).toBe(false)
  })
})

describe('decodeDraftBatchCalls', () => {
  it('decodes an ERC-20 transfer with its parameters', () => {
    const data = transferData(RECIPIENT_A, 5n)

    expect(decodeDraftBatchCalls([{ to: TOKEN, value: '0', data, operation: OperationType.Call }])).toEqual([
      {
        to: TOKEN,
        value: '0',
        data,
        operation: Operation.CALL,
        dataDecoded: {
          method: 'transfer',
          parameters: [
            { name: 'to', type: 'address', value: RECIPIENT_A },
            { name: 'value', type: 'uint256', value: '5' },
          ],
        },
      },
    ])
  })

  it('leaves native transfers and unknown selectors without decoded data', () => {
    const unknown = '0xdeadbeef' + '00'.repeat(32)

    const [native, other] = decodeDraftBatchCalls([
      { to: RECIPIENT_A, value: '1000', data: '0x', operation: OperationType.Call },
      { to: TOKEN, value: '0', data: unknown, operation: OperationType.Call },
    ])

    expect(native).toEqual({ to: RECIPIENT_A, value: '1000', data: '0x', operation: Operation.CALL })
    expect(other).toEqual({ to: TOKEN, value: '0', data: unknown, operation: Operation.CALL })
  })

  it('names a nested MultiSend call without decoding it further', () => {
    const data = multiSendData([{ to: RECIPIENT_A, value: '1', data: '0x', operation: 0 }])

    const [decoded] = decodeDraftBatchCalls([{ to: MULTI_SEND, value: '0', data, operation: OperationType.Call }])

    expect(decoded.dataDecoded).toEqual({ method: 'multiSend' })
  })
})
