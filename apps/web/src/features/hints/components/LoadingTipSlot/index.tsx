import { useMemo, useState, type ReactElement } from 'react'
import { useExecutedTxSignals } from '../../hooks/useExecutedTxSignals'
import { useHint } from '../../hooks/useHint'
import type { Hint, HintPlacement } from '../../types'
import { LoadingTipView, type LoadingTipProps } from '../LoadingTip'
import { useLoadingTipVisibility } from '../LoadingTip/useLoadingTipVisibility'

export type LoadingTipSlotProps = Omit<LoadingTipProps, 'hint'> & {
  placement: HintPlacement
  // The tx being executed, so tips can depend on it (execution screen only)
  txId?: string
}

/**
 * Renders the best loading tip for a placement, if there is one.
 * Until the tip becomes visible the slot follows the selection, so tips that need the tx details
 * can still win once they load. The tip on screen at that moment is then kept for the life of the
 * slot, so recording its show (or any later context change) never swaps it.
 */
const LoadingTipSlot = ({
  placement,
  txId,
  isLoading,
  hasUserActed,
  ...props
}: LoadingTipSlotProps): ReactElement | null => {
  const executedTx = useExecutedTxSignals(txId)
  const overrides = useMemo(() => ({ executedTx }), [executedTx])
  const selectedHint = useHint(placement, overrides)
  const [lockedHint, setLockedHint] = useState<Hint>()

  const hint = lockedHint ?? selectedHint
  const isVisible = useLoadingTipVisibility(isLoading && hasUserActed && !!hint)

  // Lock in the same render the tip becomes visible, before its show is recorded
  if (isVisible && hint && !lockedHint) {
    setLockedHint(hint)
  }

  return hint ? <LoadingTipView hint={hint} isVisible={isVisible} {...props} /> : null
}

export default LoadingTipSlot
