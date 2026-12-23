import { useEffect } from 'react'
import { TxEvent, txSubscribe } from '@/services/tx/txEvents'
import { recordTxCreation } from '../services/hintStorage'
import { useIsHintsEnabled } from './useIsHintsEnabled'

/**
 * Records locally when the user creates a transaction (a behaviour signal for hints).
 * Mounted once at the app root; does nothing while FEATURE_HINTS is off.
 */
export const useTrackTxCreation = (): void => {
  const isEnabled = useIsHintsEnabled()

  useEffect(() => {
    if (!isEnabled) return

    const unsubscribers = [
      txSubscribe(TxEvent.PROPOSED, ({ chainId, safeAddress }) => recordTxCreation(chainId, safeAddress)),
      txSubscribe(TxEvent.NESTED_SAFE_TX_CREATED, ({ chainId, safeAddress }) => recordTxCreation(chainId, safeAddress)),
    ]

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [isEnabled])
}
