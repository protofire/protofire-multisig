import { SIMPLESWAP_DISCLAIMER_NOTE } from '../constants'
import type { SimpleSwapMode } from '../types'
import { useIsSimpleSwapEnabled } from './useIsSimpleSwapEnabled'

export const useSimpleSwapDisclaimerNote = (mode: SimpleSwapMode): string | undefined => {
  const isEnabled = useIsSimpleSwapEnabled(mode)
  return isEnabled ? SIMPLESWAP_DISCLAIMER_NOTE : undefined
}
