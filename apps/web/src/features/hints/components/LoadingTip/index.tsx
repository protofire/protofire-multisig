import { useEffect, useRef, type ReactElement } from 'react'
import { Box, Fade, type SxProps, type Theme } from '@mui/material'
import { useHintScope } from '../../hooks/useHintScope'
import { useHintsDebugMode } from '../../hooks/useHintsDebugMode'
import { recordLoadingTipShown } from '../../services/hintStorage'
import type { Hint, HintId } from '../../types'
import HintCard from '../HintCard'
import { useLoadingTipVisibility } from './useLoadingTipVisibility'

type LoadingTipViewProps = {
  hint: Hint
  isVisible: boolean
  // Lets the waiting screen stay mounted until the tip has been shown for its minimum time
  onVisibleChange?: (isVisible: boolean) => void
  sx?: SxProps<Theme>
}

export type LoadingTipProps = Omit<LoadingTipViewProps, 'isVisible'> & {
  // True while the wait is in progress
  isLoading: boolean
  // True when the wait was started by the user (e.g. they submitted the Safe creation)
  hasUserActed: boolean
}

/**
 * Renders a loading tip whose visibility is decided by the caller.
 * Becoming visible counts as one show for the rotation (once per mount), except in the debug mode.
 */
export const LoadingTipView = ({ hint, isVisible, onVisibleChange, sx }: LoadingTipViewProps): ReactElement | null => {
  const { chainId, safeAddress } = useHintScope()
  const [isDebug] = useHintsDebugMode()
  const recordedHintId = useRef<HintId | undefined>(undefined)

  useEffect(() => {
    if (isDebug || !isVisible || recordedHintId.current === hint.id) return
    recordedHintId.current = hint.id
    recordLoadingTipShown(chainId, safeAddress, hint.id)
  }, [isDebug, isVisible, hint.id, chainId, safeAddress])

  useEffect(() => {
    onVisibleChange?.(isVisible)
  }, [isVisible, onVisibleChange])

  useEffect(() => () => onVisibleChange?.(false), [onVisibleChange])

  if (!isVisible) return null

  return (
    <Fade in>
      <Box sx={sx}>
        <HintCard testId="loading-tip" title={hint.title} body={hint.body} />
      </Box>
    </Fade>
  )
}

/**
 * A tip shown during a wait. Appears only after the user acted and the wait lasts longer than
 * LOADING_TIP_DELAY_MS, then stays at least LOADING_TIP_MIN_DISPLAY_MS. No buttons or CTA,
 * so it never takes the user away from the waiting screen.
 */
const LoadingTip = ({ isLoading, hasUserActed, ...props }: LoadingTipProps): ReactElement | null => {
  const isVisible = useLoadingTipVisibility(isLoading && hasUserActed)

  return <LoadingTipView isVisible={isVisible} {...props} />
}

export default LoadingTip
