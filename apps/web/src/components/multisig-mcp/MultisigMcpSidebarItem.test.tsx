import { fireEvent, render, screen } from '@/tests/test-utils'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'
import { AppRoutes } from '@/config/routes'
import MultisigMcpSidebarItem from './MultisigMcpSidebarItem'

let mockMcpUrl = 'https://gateway-mcp.example.com/mcp'

jest.mock('@/config/constants.extra', () => ({
  ...jest.requireActual('@/config/constants.extra'),
  get MCP_URL() {
    return mockMcpUrl
  },
}))

jest.mock('@/services/analytics', () => ({
  ...jest.requireActual('@/services/analytics'),
  trackEvent: jest.fn(),
}))

describe('MultisigMcpSidebarItem', () => {
  beforeEach(() => {
    mockMcpUrl = 'https://gateway-mcp.example.com/mcp'
    jest.clearAllMocks()
    localStorage.clear()
  })

  it('renders nothing when MCP_URL is empty', () => {
    mockMcpUrl = ''
    const { container } = render(<MultisigMcpSidebarItem />)
    expect(container).toBeEmptyDOMElement()
  })

  it('opens the dialog, tracks it and drops the New chip', () => {
    render(<MultisigMcpSidebarItem />)
    expect(screen.getByText('New')).toBeInTheDocument()

    fireEvent.click(screen.getByTestId('list-item-multisig-mcp'))

    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('my multisig')
    expect(screen.getByRole('link', { name: /how it works/i })).toHaveAttribute('href', AppRoutes.multisigMcp)
    expect(trackEvent).toHaveBeenCalledWith({ ...MULTISIG_MCP_EVENTS.OPEN_DIALOG, label: 'sidebar' })
    expect(screen.queryByText('New')).not.toBeInTheDocument()
  })
})
