import type { ReactElement } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { Alert, Link as MuiLink, Typography } from '@mui/material'
import { AppRoutes } from '@/config/routes'
import { useAppSelector } from '@/store'
import { selectRpc } from '@/store/settingsSlice'

/**
 * Recommends a custom RPC for the network. Render it only for Safes in links mode.
 */
const PrivateRpcBanner = ({ chainId }: { chainId: string }): ReactElement | null => {
  const router = useRouter()
  const customRpc = useAppSelector(selectRpc)[chainId]

  if (customRpc) return null

  return (
    <Alert severity="info" data-testid="private-rpc-banner" data-dd-privacy="hidden">
      <Typography variant="body2">
        To execute transactions privately, we recommend setting your own RPC for this network in{' '}
        <Link
          href={{ pathname: AppRoutes.settings.environmentVariables, query: { safe: router.query.safe } }}
          passHref
          legacyBehavior
        >
          <MuiLink>Settings → Environment variables</MuiLink>
        </Link>
        .
      </Typography>
    </Alert>
  )
}

export default PrivateRpcBanner
