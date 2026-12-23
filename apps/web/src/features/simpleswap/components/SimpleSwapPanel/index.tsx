import type { ReactElement } from 'react'
import { Box, Paper, Stack } from '@mui/material'
import DepositSteps from '../DepositSteps'
import SimpleSwapWidget from '../SimpleSwapWidget'
import CreateTransferButton from '../CreateTransferButton'
import type { SimpleSwapMode } from '../../types'

type SimpleSwapPanelProps = {
  mode: SimpleSwapMode
  onError?: () => void
}

const SimpleSwapPanel = ({ mode, onError }: SimpleSwapPanelProps): ReactElement => (
  <Paper sx={{ px: { xs: 1, md: 3 }, py: { xs: 2, md: 3 } }}>
    <Stack direction={{ xs: 'column', md: 'row' }} gap={3} alignItems={{ md: 'flex-start' }}>
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <DepositSteps mode={mode} />
      </Box>
      <Stack sx={{ flex: 1, minWidth: 0 }} gap={2} alignItems="center">
        <SimpleSwapWidget mode={mode} onError={onError} />
        <CreateTransferButton />
      </Stack>
    </Stack>
  </Paper>
)

export default SimpleSwapPanel
