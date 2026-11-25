import useSafeInfo from '@/hooks/useSafeInfo'
import { useAppSelector } from '@/store'
import { selectPrivateTxs } from '../store'
import type { PrivateTxRecord } from '../types'

export const usePrivateTxs = (): PrivateTxRecord[] => {
  const { safe, safeAddress } = useSafeInfo()
  return useAppSelector((state) => selectPrivateTxs(state, safe.chainId, safeAddress))
}
