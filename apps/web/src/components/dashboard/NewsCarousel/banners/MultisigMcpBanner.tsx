import { useState } from 'react'
import ChevronRightIcon from '@mui/icons-material/ChevronRight'
import PromoBanner from '@/components/common/PromoBanner/PromoBanner'
import MultisigMcpDialog, { MCP_DESCRIPTION } from '@/components/multisig-mcp/MultisigMcpDialog'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'

export const multisigMcpBannerID = 'multisigMcpBanner'

export const MultisigMcpBanner = ({ onDismiss }: { onDismiss: () => void }) => {
  const [open, setOpen] = useState(false)

  return (
    <>
      <PromoBanner
        title="Connect your AI agent"
        description={MCP_DESCRIPTION}
        ctaLabel="Set up"
        onCtaClick={() => setOpen(true)}
        onDismiss={onDismiss}
        endIcon={<ChevronRightIcon fontSize="small" />}
        trackingEvents={MULTISIG_MCP_EVENTS.OPEN_FROM_BANNER}
        trackHideProps={MULTISIG_MCP_EVENTS.HIDE_DASHBOARD_BANNER}
        ctaVariant="text"
      />
      <MultisigMcpDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}
