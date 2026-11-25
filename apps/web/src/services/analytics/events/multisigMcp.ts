import type { AnalyticsEvent } from '../types'

const MULTISIG_MCP_CATEGORY = 'multisig-mcp'

export const MULTISIG_MCP_EVENTS = {
  SECTION_VIEWED: {
    action: 'Multisig MCP section viewed',
    category: MULTISIG_MCP_CATEGORY,
  },
  OPEN_DIALOG: {
    action: 'Open Multisig MCP dialog',
    category: MULTISIG_MCP_CATEGORY,
  },
  COPY_CONFIG: {
    action: 'Copy Multisig MCP config',
    category: MULTISIG_MCP_CATEGORY,
  },
  ONE_CLICK_INSTALL: {
    action: 'Multisig MCP one-click install',
    category: MULTISIG_MCP_CATEGORY,
  },
  COPY_PROMPT: {
    action: 'Copy Multisig MCP example prompt',
    category: MULTISIG_MCP_CATEGORY,
  },
  OPEN_PAGE: {
    action: 'Open Multisig MCP page',
    category: MULTISIG_MCP_CATEGORY,
  },
  OPEN_FROM_BANNER: {
    action: 'Open Multisig MCP from banner',
    category: MULTISIG_MCP_CATEGORY,
  },
  HIDE_DASHBOARD_BANNER: {
    action: 'Hide Multisig MCP dashboard banner',
    category: MULTISIG_MCP_CATEGORY,
  },
} as const satisfies Record<string, AnalyticsEvent>
