import { useEffect } from 'react'
import { useAppDispatch } from '@/store'
import { assignPrivateTxLocalIds } from '../store'
import type { PrivateTxRecord } from '../types'

/** Records stored before local ids existed get one lazily, so they can be opened without the hash in the URL. */
export const useEnsurePrivateTxLocalIds = (records: PrivateTxRecord[]): void => {
  const dispatch = useAppDispatch()

  useEffect(() => {
    const missing = records.filter((record) => !record.localId)
    if (!missing.length) return
    dispatch(
      assignPrivateTxLocalIds(
        missing.map(({ chainId, safeAddress, safeTxHash }) => ({ chainId, safeAddress, safeTxHash })),
      ),
    )
  }, [records, dispatch])
}
