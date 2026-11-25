import { useEffect, useState, type ReactElement } from 'react'
import { Box, Checkbox, FormControlLabel, Typography } from '@mui/material'
import { PUBLIC_MEMPOOL_CHAIN_IDS } from '../../constants'

type ExecuteChecklistProps = {
  chainId: string
  onChange: (isReady: boolean) => void
}

const ExecuteChecklist = ({ chainId, onChange }: ExecuteChecklistProps): ReactElement => {
  const isPublicMempool = PUBLIC_MEMPOOL_CHAIN_IDS.includes(chainId)
  const [isPrivateRpcConfirmed, setIsPrivateRpcConfirmed] = useState(false)

  useEffect(() => {
    onChange(!isPublicMempool || isPrivateRpcConfirmed)
  }, [isPublicMempool, isPrivateRpcConfirmed, onChange])

  return (
    <Box data-testid="execute-checklist" data-dd-privacy="hidden">
      {isPublicMempool ? (
        <>
          <Typography variant="body2" color="text.secondary">
            Transactions on this network pass through a public mempool, where anyone can see them before they are
            executed.
          </Typography>
          <FormControlLabel
            control={
              <Checkbox checked={isPrivateRpcConfirmed} onChange={(_, checked) => setIsPrivateRpcConfirmed(checked)} />
            }
            label="My wallet sends this transaction through a private RPC"
          />
        </>
      ) : (
        <Typography variant="body2" color="text.secondary">
          The transaction and its data become public on-chain once it is executed.
        </Typography>
      )}
    </Box>
  )
}

export default ExecuteChecklist
