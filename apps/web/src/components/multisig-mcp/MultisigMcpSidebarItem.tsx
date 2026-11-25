import { useState } from 'react'
import { Chip, ListItem } from '@mui/material'
import SmartToyOutlinedIcon from '@mui/icons-material/SmartToyOutlined'
import { SidebarListItemButton, SidebarListItemIcon, SidebarListItemText } from '@/components/sidebar/SidebarList'
import { MCP_URL } from '@/config/constants.extra'
import useLocalStorage from '@/services/local-storage/useLocalStorage'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'
import MultisigMcpDialog from './MultisigMcpDialog'

export const MCP_SEEN_STORAGE_KEY = 'multisigMcpSeen'

const MultisigMcpSidebarItem = () => {
  const [open, setOpen] = useState(false)
  const [seen = false, setSeen] = useLocalStorage<boolean>(MCP_SEEN_STORAGE_KEY)

  if (!MCP_URL) return null

  const handleOpen = () => {
    setOpen(true)
    setSeen(true)
    trackEvent({ ...MULTISIG_MCP_EVENTS.OPEN_DIALOG, label: 'sidebar' })
  }

  return (
    <>
      <ListItem style={{ padding: 'var(--space-1) var(--space-1) 0' }}>
        <SidebarListItemButton onClick={handleOpen} data-testid="list-item-multisig-mcp">
          <SidebarListItemIcon color="primary">
            <SmartToyOutlinedIcon />
          </SidebarListItemIcon>
          <SidebarListItemText bold>Multisig MCP</SidebarListItemText>
          {!seen && <Chip label="New" size="small" color="success" sx={{ height: 20, fontSize: 11 }} />}
        </SidebarListItemButton>
      </ListItem>
      <MultisigMcpDialog open={open} onClose={() => setOpen(false)} />
    </>
  )
}

export default MultisigMcpSidebarItem
