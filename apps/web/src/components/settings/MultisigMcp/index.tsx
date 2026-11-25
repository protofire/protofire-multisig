import { useEffect, useRef } from 'react'
import Link from 'next/link'
import { Grid, Link as MuiLink, Paper, Typography } from '@mui/material'
import useOnceVisible from '@/hooks/useOnceVisible'
import { MCP_URL } from '@/config/constants.extra'
import { AppRoutes } from '@/config/routes'
import ConnectMcp from '@/components/multisig-mcp/ConnectMcp'
import { MCP_DESCRIPTION } from '@/components/multisig-mcp/MultisigMcpDialog'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'

export const MULTISIG_MCP_SECTION_ID = 'multisig-mcp'

const MultisigMcp = () => {
  const sectionRef = useRef<HTMLDivElement>(null)
  const isVisible = useOnceVisible(sectionRef)

  useEffect(() => {
    if (isVisible) trackEvent(MULTISIG_MCP_EVENTS.SECTION_VIEWED)
  }, [isVisible])

  if (!MCP_URL) return null

  return (
    <Paper ref={sectionRef} id={MULTISIG_MCP_SECTION_ID} sx={{ p: 4, mb: 2 }}>
      <Grid container spacing={3}>
        <Grid item lg={4} xs={12}>
          <Typography variant="h4" fontWeight={700}>
            Multisig MCP
          </Typography>
        </Grid>

        <Grid item xs>
          <Typography mb={2}>
            {MCP_DESCRIPTION} The connection is read-only.{' '}
            <Link href={AppRoutes.multisigMcp} passHref legacyBehavior>
              <MuiLink onClick={() => trackEvent(MULTISIG_MCP_EVENTS.OPEN_PAGE)}>Learn more</MuiLink>
            </Link>
          </Typography>

          <ConnectMcp />
        </Grid>
      </Grid>
    </Paper>
  )
}

export default MultisigMcp
