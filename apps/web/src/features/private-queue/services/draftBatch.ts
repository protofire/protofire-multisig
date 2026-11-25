import { decodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { OperationType, type SafeTransaction, type SafeTransactionData } from '@safe-global/types-kit'
import type { BaseDataDecoded, MultiSend } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { Operation } from '@safe-global/store/gateway/types'
import type { CallOnlyTxData } from '@/store/batchSlice'
import { isMultiSendCalldata } from '@/utils/transaction-calldata'
import { isSafePaysTx } from '@/services/tx/gasTokenFee'
import { SafeAppsName } from '@/config/constants'
import type { DecodedCall } from '../types'
import { decodePrivateCalldata } from './decodeCalldata'

type BatchableTx = Pick<SafeTransactionData, 'to' | 'value' | 'data'>

const toCall = ({ to, value, data }: BatchableTx): CallOnlyTxData => ({
  to,
  value,
  data,
  operation: OperationType.Call,
})

/** Splits a Safe transaction into the call-only items of the draft batch, without touching the network. */
export const safeTxToBatchCalls = (tx: BatchableTx): CallOnlyTxData[] =>
  isMultiSendCalldata(tx.data) ? decodeMultiSendData(tx.data).map(toCall) : [toCall(tx)]

export const canAddToDraftBatch = (safeTx: SafeTransaction, appName?: string): boolean => {
  if (isSafePaysTx(safeTx)) return false
  if (safeTx.data.operation === OperationType.Call) return true
  return isMultiSendCalldata(safeTx.data.data) && appName === SafeAppsName.TRANSACTION_BUILDER
}

const toDataDecoded = (decoded: DecodedCall): BaseDataDecoded | undefined => {
  switch (decoded.kind) {
    case 'call':
      return {
        method: decoded.method,
        parameters: decoded.params.map(({ name, type, value }) => ({ name, type, value })),
      }
    case 'multisend':
      return { method: 'multiSend' }
    default:
      return undefined
  }
}

/** Decodes draft batch items locally into the shape the batch sidebar renders. */
export const decodeDraftBatchCalls = (calls: CallOnlyTxData[]): MultiSend[] =>
  calls.map(({ to, value, data }) => {
    const dataDecoded = toDataDecoded(decodePrivateCalldata({ to, value, data, operation: 0 }))
    return {
      to,
      value,
      data,
      operation: Operation.CALL,
      ...(dataDecoded && { dataDecoded }),
    }
  })
