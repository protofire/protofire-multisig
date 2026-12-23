import { useEffect, useState, type ReactElement } from 'react'
import { Box, Skeleton } from '@mui/material'
import {
  getSimpleSwapWidgetUrl,
  SIMPLESWAP_IFRAME_SANDBOX,
  SIMPLESWAP_LOAD_TIMEOUT_MS,
  SIMPLESWAP_WIDGET_HEIGHT,
  SIMPLESWAP_WIDGET_MAX_WIDTH,
} from '../../constants'
import type { SimpleSwapMode } from '../../types'

type SimpleSwapWidgetProps = {
  mode: SimpleSwapMode
  onError?: () => void
}

const SimpleSwapWidget = ({ mode, onError }: SimpleSwapWidgetProps): ReactElement => {
  const [isLoaded, setIsLoaded] = useState(false)

  useEffect(() => {
    if (isLoaded) return

    const timeout = setTimeout(() => onError?.(), SIMPLESWAP_LOAD_TIMEOUT_MS)
    return () => clearTimeout(timeout)
  }, [isLoaded, onError])

  return (
    <Box sx={{ position: 'relative', width: '100%', maxWidth: SIMPLESWAP_WIDGET_MAX_WIDTH, mx: 'auto' }}>
      {!isLoaded && (
        <Skeleton
          variant="rounded"
          data-testid="simpleswap-skeleton"
          sx={{ position: 'absolute', inset: 0, width: '100%', height: SIMPLESWAP_WIDGET_HEIGHT }}
        />
      )}
      <iframe
        id={`simpleswap-frame-${mode}`}
        title="SimpleSwap widget"
        src={getSimpleSwapWidgetUrl(mode)}
        sandbox={SIMPLESWAP_IFRAME_SANDBOX}
        allow="clipboard-write"
        referrerPolicy="no-referrer"
        onLoad={() => setIsLoaded(true)}
        style={{
          width: '100%',
          maxWidth: SIMPLESWAP_WIDGET_MAX_WIDTH,
          height: SIMPLESWAP_WIDGET_HEIGHT,
          border: 0,
          display: 'block',
          margin: '0 auto',
          visibility: isLoaded ? 'visible' : 'hidden',
        }}
      />
    </Box>
  )
}

export default SimpleSwapWidget
