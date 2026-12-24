import type { TransactionDetails } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import { TransactionInfoType } from '@safe-global/store/gateway/types'
import { sameAddress } from '@safe-global/utils/utils/addresses'
import { isManageSignersView } from '@/components/tx/confirmation-views/utils'
import type { AddressBook } from '@/store/addressBookSlice'
import { isMultiSendTxInfo, isOutgoingTransfer } from '@/utils/transaction-guards'
import type { ExecutedTxKind, ExecutedTxSignal } from '../types'

// Swap fulfilments are transfers too, but their recipient is the settlement contract
const getTransferOutRecipient = ({ txInfo }: TransactionDetails): string | undefined =>
  txInfo.type === TransactionInfoType.TRANSFER && isOutgoingTransfer(txInfo) ? txInfo.recipient.value : undefined

const getExecutedTxKind = (txDetails: TransactionDetails): ExecutedTxKind => {
  if (isManageSignersView(txDetails.txInfo, txDetails.txData)) return 'owners'
  if (getTransferOutRecipient(txDetails)) return 'transfer-out'
  if (isMultiSendTxInfo(txDetails.txInfo)) return 'batch'
  return 'other'
}

const isInAddressBook = (addressBook: AddressBook, address: string): boolean =>
  Object.keys(addressBook).some((entry) => sameAddress(entry, address))

/**
 * Maps the executed transaction to the signals the execution screen tips use.
 * Returns `undefined` while the details are loading (or when there is no tx).
 */
export const getExecutedTxSignal = (
  txDetails: TransactionDetails | undefined,
  addressBook: AddressBook,
): ExecutedTxSignal | undefined => {
  if (!txDetails) return undefined

  const recipient = getTransferOutRecipient(txDetails)

  return {
    kind: getExecutedTxKind(txDetails),
    recipientKnown: !!recipient && isInAddressBook(addressBook, recipient),
  }
}
