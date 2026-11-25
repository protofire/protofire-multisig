import { useState } from 'react'
import { Box, Button, Stack, Tab, Tabs, Typography } from '@mui/material'
import CopyButton from '@/components/common/CopyButton'
import { MCP_URL } from '@/config/constants.extra'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'
import { MCP_CLIENTS } from './clients'

const ConnectMcp = () => {
  const [tab, setTab] = useState(0)

  if (!MCP_URL) return null

  const client = MCP_CLIENTS[tab]
  const config = client.config(MCP_URL)

  return (
    <Box>
      <Tabs value={tab} onChange={(_, value: number) => setTab(value)} variant="scrollable">
        {MCP_CLIENTS.map(({ label }) => (
          <Tab key={label} label={label} />
        ))}
      </Tabs>

      {client.installLink && (
        <Button
          variant="contained"
          size="small"
          href={client.installLink(MCP_URL)}
          onClick={() => trackEvent({ ...MULTISIG_MCP_EVENTS.ONE_CLICK_INSTALL, label: client.label })}
          sx={{ mt: 2 }}
        >
          Add to {client.label}
        </Button>
      )}

      {client.hint && (
        <Typography variant="body2" color="text.secondary" mt={2}>
          {client.hint}
        </Typography>
      )}

      <Stack
        direction="row"
        alignItems="flex-start"
        justifyContent="space-between"
        gap={1}
        mt={2}
        p={2}
        bgcolor="background.main"
        borderRadius="6px"
      >
        <Box
          component="pre"
          data-testid="multisig-mcp-config"
          m={0}
          fontFamily="monospace"
          fontSize="14px"
          whiteSpace="pre-wrap"
          sx={{ wordBreak: 'break-all' }}
        >
          {config}
        </Box>
        <CopyButton
          text={config}
          onCopy={() => trackEvent({ ...MULTISIG_MCP_EVENTS.COPY_CONFIG, label: client.label })}
        />
      </Stack>
    </Box>
  )
}

export default ConnectMcp
