import { useCallback, useState, type ReactElement, type ReactNode } from 'react'
import { Alert, Box } from '@mui/material'
import ProviderSwitch from '../ProviderSwitch'
import SimpleSwapPanel from '../SimpleSwapPanel'
import { SIMPLESWAP_UNAVAILABLE_MESSAGE } from '../../constants'
import { SwapProvider, type SimpleSwapMode } from '../../types'

type SwapProviderSelectorProps = {
  mode: SimpleSwapMode
  lifi: ReactNode
}

const SwapProviderSelector = ({ mode, lifi }: SwapProviderSelectorProps): ReactElement => {
  const [provider, setProvider] = useState<SwapProvider>(SwapProvider.LIFI)
  const [isUnavailable, setIsUnavailable] = useState(false)
  const [hasOpenedSimpleSwap, setHasOpenedSimpleSwap] = useState(false)

  const onProviderChange = useCallback((next: SwapProvider) => {
    setProvider(next)
    if (next === SwapProvider.SIMPLESWAP) setHasOpenedSimpleSwap(true)
  }, [])

  const onSimpleSwapError = useCallback(() => {
    setIsUnavailable(true)
    setProvider(SwapProvider.LIFI)
    setHasOpenedSimpleSwap(false)
  }, [])

  const isSimpleSwap = provider === SwapProvider.SIMPLESWAP

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%', gap: 2 }}>
      <Box sx={{ display: 'flex', justifyContent: 'center', px: { xs: 2, md: 0 }, pt: 2 }}>
        {isUnavailable ? (
          <Alert severity="info" data-testid="simpleswap-unavailable">
            {SIMPLESWAP_UNAVAILABLE_MESSAGE}
          </Alert>
        ) : (
          <ProviderSwitch value={provider} onChange={onProviderChange} />
        )}
      </Box>

      <Box sx={{ flex: 1, minHeight: 0, display: isSimpleSwap ? 'none' : 'block' }}>{lifi}</Box>

      {hasOpenedSimpleSwap && (
        <Box sx={{ px: { xs: 0, md: 3 }, pb: 3, display: isSimpleSwap ? 'block' : 'none' }}>
          <SimpleSwapPanel mode={mode} onError={onSimpleSwapError} />
        </Box>
      )}
    </Box>
  )
}

export default SwapProviderSelector
