import Link from 'next/link'
import { DialogContent, Link as MuiLink, Stack, Typography } from '@mui/material'
import ModalDialog from '@/components/common/ModalDialog'
import { AppRoutes } from '@/config/routes'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'
import ConnectMcp from './ConnectMcp'
import ExamplePrompts, { getExamplePrompts, usePromptAccount } from './ExamplePrompts'
import McpHighlights from './McpHighlights'

export const MCP_DESCRIPTION =
  'Let Claude, Codex, Cursor or VS Code read your multisig accounts: balances, pending transactions and history.'

const MultisigMcpDialog = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  const account = usePromptAccount()

  return (
    <ModalDialog open={open} onClose={onClose} dialogTitle="Multisig MCP" hideChainIndicator maxWidth="sm" fullWidth>
      <DialogContent>
        <Stack gap={3}>
          <Stack gap={1.5}>
            <Typography>{MCP_DESCRIPTION}</Typography>
            <McpHighlights />
          </Stack>

          <ConnectMcp />

          <Stack gap={1}>
            <Typography fontWeight={700}>Then ask, for example</Typography>
            <ExamplePrompts prompts={getExamplePrompts(account)} />
          </Stack>

          <Typography variant="body2" color="text.secondary">
            Only use the URL shown here.{' '}
            <Link href={AppRoutes.multisigMcp} passHref legacyBehavior>
              <MuiLink onClick={() => trackEvent(MULTISIG_MCP_EVENTS.OPEN_PAGE)}>
                How it works and why it&apos;s safe
              </MuiLink>
            </Link>
          </Typography>
        </Stack>
      </DialogContent>
    </ModalDialog>
  )
}

export default MultisigMcpDialog
