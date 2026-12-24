import type { MouseEvent, ReactElement } from 'react'
import { ToggleButton, ToggleButtonGroup, Typography } from '@mui/material'
import { SwapProvider } from '../../types'

type ProviderSwitchProps = {
  value: SwapProvider
  onChange: (provider: SwapProvider) => void
}

const PROVIDER_OPTIONS: ReadonlyArray<{ value: SwapProvider; label: string; caption: string }> = [
  { value: SwapProvider.LIFI, label: 'LI.FI', caption: 'Safe transaction' },
  { value: SwapProvider.SIMPLESWAP, label: 'SimpleSwap', caption: 'Manual transfer' },
]

const ProviderSwitch = ({ value, onChange }: ProviderSwitchProps): ReactElement => {
  const handleChange = (_: MouseEvent<HTMLElement>, next: SwapProvider | null) => {
    if (next) onChange(next)
  }

  return (
    <ToggleButtonGroup
      value={value}
      exclusive
      onChange={handleChange}
      aria-label="Swap provider"
      sx={{ width: { xs: '100%', md: 'auto' } }}
    >
      {PROVIDER_OPTIONS.map((option) => (
        <ToggleButton
          key={option.value}
          value={option.value}
          data-testid={`provider-switch-${option.value}`}
          sx={{ flex: { xs: 1, md: 'initial' }, flexDirection: 'column', textTransform: 'none', px: 3, py: 1 }}
        >
          <Typography variant="body2" fontWeight={700}>
            {option.label}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {option.caption}
          </Typography>
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  )
}

export default ProviderSwitch
