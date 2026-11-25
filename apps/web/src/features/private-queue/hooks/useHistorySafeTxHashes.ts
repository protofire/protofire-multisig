import { useMemo } from 'react'
import { useAppSelector } from '@/store'
import { selectTxHistory } from '@/store/txHistorySlice'
import { getHistorySafeTxHashes } from '../utils/historyHashes'

export const useHistorySafeTxHashes = (safeAddress: string): string[] => {
  const history = useAppSelector(selectTxHistory).data
  return useMemo(() => getHistorySafeTxHashes(history, safeAddress), [history, safeAddress])
}
