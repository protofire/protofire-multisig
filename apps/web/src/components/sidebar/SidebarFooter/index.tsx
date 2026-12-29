import { type ReactElement, useEffect } from 'react'
import NextLink from 'next/link'
import { BEAMER_SELECTOR, loadBeamer } from '@/services/beamer'
import { useAppDispatch, useAppSelector } from '@/store'
import { CookieAndTermType, hasConsentFor } from '@/store/cookiesAndTermsSlice'
import { openCookieBanner } from '@/store/popupSlice'
import BeamerIcon from '@/public/images/sidebar/whats-new.svg'
import HelpCenterIcon from '@/public/images/sidebar/help-center.svg'
import { Divider, IconButton, ListItem, Stack, SvgIcon, Box, Link, Tooltip } from '@mui/material'
import DebugToggle from '../DebugToggle'
import SponsoredDivider from '../SponsoredDivider'
import { IS_PRODUCTION } from '@/config/constants'
import { AppRoutes } from '@/config/routes'
import Track from '@/components/common/Track'
import { OVERVIEW_EVENTS } from '@/services/analytics/events/overview'
import { MixpanelEventParams } from '@/services/analytics/mixpanel-events'
import { useCurrentChain } from '@/hooks/useChains'
import { HELP_CENTER_URL } from '@safe-global/utils/config/constants'
import { NEW_SUGGESTION_FORM, PROTOFIRE_SUPPORT_LINK } from '@/config/constants.extra'
import { SidebarListItemButton, SidebarListItemIcon, SidebarListItemText } from '../SidebarList'
import ProtofireLogo from '@/public/images/protofire.svg'
import SuggestionIcon from '@/public/images/common/lightbulb.svg'
import { darkPalette } from '@safe-global/theme'
import IndexingStatus from '@/components/sidebar/IndexingStatus'
import { useIsOfficialHost } from '@/hooks/useIsOfficialHost'
import MultisigMcpSidebarItem from '@/components/multisig-mcp/MultisigMcpSidebarItem'

const SidebarFooter = (): ReactElement => {
  const dispatch = useAppDispatch()
  const chain = useCurrentChain()
  const hasBeamerConsent = useAppSelector((state) => hasConsentFor(state, CookieAndTermType.UPDATES))
  const isOfficialHost = useIsOfficialHost()

  useEffect(() => {
    // Initialise Beamer when consent was previously given
    if (hasBeamerConsent && chain?.shortName) {
      loadBeamer(chain.shortName)
    }
  }, [hasBeamerConsent, chain?.shortName])

  const handleBeamer = () => {
    if (!hasBeamerConsent) {
      dispatch(openCookieBanner({ warningKey: CookieAndTermType.UPDATES }))
    }
  }

  return (
    <>
      {!IS_PRODUCTION && (
        <>
          <Divider flexItem sx={{ borderColor: 'background.main' }} />

          <ListItem disablePadding>
            <DebugToggle />
          </ListItem>
        </>
      )}
      <SponsoredDivider />

      <MultisigMcpSidebarItem />

      <ListItem style={{ padding: 'var(--space-1)' }}>
        <a target="_blank" rel="noopener noreferrer" href={PROTOFIRE_SUPPORT_LINK} style={{ width: '100%' }}>
          <SidebarListItemButton>
            <SidebarListItemIcon color="primary">
              <HelpCenterIcon />
            </SidebarListItemIcon>
            <SidebarListItemText data-testid="list-item-need-help" bold>
              Need help?
            </SidebarListItemText>
          </SidebarListItemButton>
        </a>
      </ListItem>

      <ListItem style={{ padding: '0 var(--space-1) 0' }}>
        <a target="_blank" rel="noopener noreferrer" href={NEW_SUGGESTION_FORM} style={{ width: '100%' }}>
          <SidebarListItemButton>
            <SidebarListItemIcon color="primary">
              <SuggestionIcon />
            </SidebarListItemIcon>
            <SidebarListItemText bold>New Features Suggestion?</SidebarListItemText>
          </SidebarListItemButton>
        </a>
      </ListItem>
      <ListItem>
        <SidebarListItemText
          slotProps={{
            primary: {
              variant: 'caption',
            },
          }}
        >
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
            Operated by <SvgIcon component={ProtofireLogo} inheritViewBox fontSize="small" sx={{ mx: 0.5 }} />
            <Link
              target="_blank"
              href="https://safe.protofire.io"
              sx={{ color: darkPalette.primary.main, textDecoration: 'none' }}
            >
              Protofire
            </Link>
          </Box>
        </SidebarListItemText>
      </ListItem>
      <Stack direction="row" alignItems="center" spacing={1} my={0.5} mx={1}>
        <IndexingStatus />
        {isOfficialHost && (
          <>
            <Box ml="auto !important">
              <Track
                {...OVERVIEW_EVENTS.WHATS_NEW}
                mixpanelParams={{ [MixpanelEventParams.SIDEBAR_ELEMENT]: "What's New" }}
              >
                <IconButton
                  onClick={handleBeamer}
                  id={BEAMER_SELECTOR}
                  data-testid="list-item-whats-new"
                  color="primary"
                >
                  <SvgIcon component={BeamerIcon} inheritViewBox fontSize="small" />
                </IconButton>
              </Track>
            </Box>
            <Track
              {...OVERVIEW_EVENTS.HELP_CENTER}
              mixpanelParams={{ [MixpanelEventParams.SIDEBAR_ELEMENT]: 'Help Center' }}
            >
              <IconButton href={HELP_CENTER_URL} target="_blank" data-testid="list-item-need-help" color="primary">
                <SvgIcon component={HelpCenterIcon} inheritViewBox fontSize="small" />
              </IconButton>
            </Track>
          </>
        )}
        {!isOfficialHost && (
          <Box ml="auto !important">
            <Track
              {...OVERVIEW_EVENTS.WHATS_NEW}
              mixpanelParams={{ [MixpanelEventParams.SIDEBAR_ELEMENT]: "What's New" }}
            >
              <Tooltip title="See the latest features, updates and fixes" placement="right" arrow>
                <IconButton
                  component={NextLink}
                  href={AppRoutes.changelog}
                  aria-label="What's new"
                  data-testid="list-item-whats-new"
                  color="primary"
                >
                  <SvgIcon component={BeamerIcon} inheritViewBox fontSize="small" />
                </IconButton>
              </Tooltip>
            </Track>
          </Box>
        )}
      </Stack>
    </>
  )
}

export default SidebarFooter
