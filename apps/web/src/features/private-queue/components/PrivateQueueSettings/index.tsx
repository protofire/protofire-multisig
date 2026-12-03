import type { ReactElement } from 'react'
import { FormControlLabel, Grid, Paper, Switch, Typography } from '@mui/material'
import useSafeInfo from '@/hooks/useSafeInfo'
import { useAppDispatch, useAppSelector } from '@/store'
import { selectPrivateQueueMode, setPrivateQueueMode } from '../../store'
import { isPrivateQueueSupportedVersion } from '../../utils/version'

const PrivateQueueSettings = (): ReactElement => {
  const { safe, safeAddress } = useSafeInfo()
  const dispatch = useAppDispatch()
  const mode = useAppSelector((state) => selectPrivateQueueMode(state, safe.chainId, safeAddress))
  const isSupported = safe.deployed && isPrivateQueueSupportedVersion(safe.version)

  const handleChange = (checked: boolean) =>
    dispatch(setPrivateQueueMode({ chainId: safe.chainId, safeAddress, mode: checked ? 'links' : 'off' }))

  return (
    <Paper sx={{ padding: 4 }} data-testid="private-queue-settings" data-dd-privacy="hidden">
      <Grid container spacing={3}>
        <Grid item lg={4} xs={12}>
          <Typography variant="h4" fontWeight="bold" mb={1}>
            Transaction privacy
          </Typography>
        </Grid>

        <Grid item xs>
          <Typography mb={2}>
            New transactions are not sent to our servers. You pass them to co-owners as private links. Every co-owner
            must turn this on by switching on the toggle below.
          </Typography>
          <FormControlLabel
            control={
              <Switch
                checked={mode === 'links'}
                disabled={!isSupported && mode !== 'links'}
                onChange={(_, checked) => handleChange(checked)}
              />
            }
            label="Private queue"
          />
        </Grid>
      </Grid>
    </Paper>
  )
}

export default PrivateQueueSettings
