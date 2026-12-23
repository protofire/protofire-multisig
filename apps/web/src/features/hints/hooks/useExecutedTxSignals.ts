import { useMemo } from 'react'
import { useTransactionsGetTransactionByIdV1Query } from '@safe-global/store/gateway/AUTO_GENERATED/transactions'
import useAddressBook from '@/hooks/useAddressBook'
import useChainId from '@/hooks/useChainId'
import { getExecutedTxSignal } from '../services/executedTxSignal'
import type { ExecutedTxSignal } from '../types'

/**
 * Signals about the transaction on the execution screen. Reuses the RTK cache entry the execution
 * screen already fills: unlike `useTxDetails`, it does not refetch on mount, so it never adds a request.
 * `undefined` without a `txId` or while the details load.
 */
export const useExecutedTxSignals = (txId?: string): ExecutedTxSignal | undefined => {
  const chainId = useChainId()
  const { currentData: txDetails } = useTransactionsGetTransactionByIdV1Query(
    { chainId: chainId || '', id: txId || '' },
    { skip: !chainId || !txId },
  )
  const addressBook = useAddressBook()

  return useMemo(() => getExecutedTxSignal(txDetails, addressBook), [txDetails, addressBook])
}
