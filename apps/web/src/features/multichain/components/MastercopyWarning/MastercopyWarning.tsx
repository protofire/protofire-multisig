import { useCallback, useContext, type ReactNode } from 'react'
import { Alert, AlertTitle, Box, Button, SvgIcon, Typography } from '@mui/material'
import { TxModalContext } from '@/components/tx-flow'
import { MigrateSafeL2Flow, UpdateSafeFlow } from '@/components/tx-flow/flows'
import { ActionCard } from '@/components/common/ActionCard'
import ExternalLink from '@/components/common/ExternalLink'
import CheckWallet from '@/components/common/CheckWallet'
import InfoIcon from '@/public/images/notifications/info.svg'
import WarningIcon from '@/public/images/notifications/warning.svg'
import useIsSafeOwner from '@/hooks/useIsSafeOwner'
import { trackEvent } from '@/services/analytics'
import { ATTENTION_PANEL_EVENTS } from '@/services/analytics/events/attention-panel'
import madProps from '@/utils/mad-props'
import { useMastercopyMigration, type MastercopyMigration } from '../../hooks/useMastercopyMigration'
const CLI_LINK = 'https://github.com/5afe/safe-cli'

type MastercopyWarningProps = {
  /**
   * `dashboard` (default) renders the compact ActionCard shown in the attention panel.
   * `settings` renders the richer Alert shown on the Contract version settings page,
   * which also prompts non-critical updates.
   */
  variant?: 'dashboard' | 'settings'
}

const WarningAlertShell = ({ testId, title, children }: { testId: string; title: string; children: ReactNode }) => (
  <Alert
    data-testid={testId}
    severity="warning"
    icon={<SvgIcon component={WarningIcon} inheritViewBox />}
    sx={{ borderRadius: 1, alignItems: 'flex-start' }}
  >
    <AlertTitle sx={{ fontWeight: 700, mb: children ? 1 : 0 }}>{title}</AlertTitle>
    {children}
  </Alert>
)

export const InternalMastercopyWarning = ({
  variant = 'dashboard',
  migration,
  isOwner,
}: MastercopyWarningProps & { migration: MastercopyMigration; isOwner: boolean }) => {
  const { action, isCritical, isOfficialDeployer, isBytecodeLoading, latestVersion, changelogUrl } = migration
  const { setTxFlow } = useContext(TxModalContext)
  const openMigrateModal = useCallback(() => setTxFlow(<MigrateSafeL2Flow />), [setTxFlow])
  const openUpdateModal = useCallback(() => setTxFlow(<UpdateSafeFlow />), [setTxFlow])

  if (isBytecodeLoading) return null

  if (action === 'migrate') {
    return (
      <WarningAlertShell testId="action-card" title="This Safe is running an unsupported version">
        <Typography variant="body2" component="div">
          It may miss security fixes and improvements. You should migrate it to a compatible version.
          <Box mt={2}>
            <Button
              variant="outlined"
              size="small"
              data-testid="migrate-mastercopy-btn"
              onClick={() => {
                trackEvent(ATTENTION_PANEL_EVENTS.MIGRATE_MASTERCOPY)
                openMigrateModal()
              }}
            >
              Migrate
            </Button>
          </Box>
        </Typography>
      </WarningAlertShell>
    )
  }

  if (action === 'redeploy') {
    return (
      <WarningAlertShell
        testId="redeploy-mastercopy-warning"
        title={`This Safe can't be upgraded to ${latestVersion} on this network.`}
      >
        <Typography variant="body2">
          zkSync Safes created before the EVM upgrade can&apos;t move to the new contracts in place. To use the latest
          version, create a new Safe and transfer your assets to it.
        </Typography>
      </WarningAlertShell>
    )
  }

  if (action === 'cli') {
    return (
      <WarningAlertShell testId="action-card" title="This Safe is running an unsupported version">
        <Typography variant="body2" component="div">
          It may miss security fixes and improvements. You must use our CLI tool to migrate.
          <Box mt={2}>
            <Button
              variant="outlined"
              size="small"
              component="a"
              href={CLI_LINK}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="get-cli-link"
              onClick={() => trackEvent(ATTENTION_PANEL_EVENTS.GET_CLI_MASTERCOPY)}
            >
              Get CLI
            </Button>
          </Box>
        </Typography>
      </WarningAlertShell>
    )
  }

  if (action === 'update' && isOfficialDeployer) {
    if (variant === 'settings') {
      return (
        <Alert severity="success" icon={<SvgIcon component={InfoIcon} inheritViewBox color="secondary" />}>
          <AlertTitle sx={{ fontWeight: 700 }}>
            New version is available: {latestVersion} (<ExternalLink href={changelogUrl}>changelog</ExternalLink>)
          </AlertTitle>
          <Typography mb={2}>
            Update now to take advantage of new features and the highest security standards available. You will need to
            confirm this update just like any other transaction.
          </Typography>
          <CheckWallet>
            {(isOk) => (
              <Button onClick={openUpdateModal} variant="contained" disabled={!isOk}>
                Update
              </Button>
            )}
          </CheckWallet>
        </Alert>
      )
    }

    if (isCritical) {
      return (
        <ActionCard
          severity="info"
          title={`New Safe version is available - ${latestVersion}. `}
          content="Update now to take advantage of new features and the highest security standards available. You will need to confirm this update just like any other transaction."
          action={isOwner ? { label: 'Update', onClick: openUpdateModal } : undefined}
          trackingEvent={ATTENTION_PANEL_EVENTS.UPDATE_OUTDATED_MASTERCOPY}
          actionTestId="update-mastercopy-btn"
        />
      )
    }
  }

  return null
}

export const MastercopyWarning = madProps(InternalMastercopyWarning, {
  migration: useMastercopyMigration,
  isOwner: useIsSafeOwner,
})
