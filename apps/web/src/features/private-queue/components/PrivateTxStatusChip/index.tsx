import type { ReactElement } from 'react'
import { Chip } from '@mui/material'
import type { PrivateTxStatus } from '../../types'
import { PRIVATE_TX_STATUS_LABELS } from '../../utils/status'

type StatusColors = { color: string; backgroundColor: string }

const paletteColors = (name: 'warning' | 'success' | 'info' | 'error'): StatusColors => ({
  color: `${name}.main`,
  backgroundColor: `${name}.background`,
})

const STATUS_COLORS: Record<PrivateTxStatus, StatusColors> = {
  'awaiting-signatures': paletteColors('warning'),
  ready: paletteColors('success'),
  'future-nonce': { color: 'text.primary', backgroundColor: 'background.secondary' },
  executed: paletteColors('info'),
  outdated: paletteColors('error'),
}

const PrivateTxStatusChip = ({ status }: { status: PrivateTxStatus }): ReactElement => (
  <Chip
    size="small"
    label={PRIVATE_TX_STATUS_LABELS[status]}
    sx={{ ...STATUS_COLORS[status], fontWeight: 'bold' }}
    data-testid="private-tx-status"
    data-dd-privacy="hidden"
  />
)

export default PrivateTxStatusChip
