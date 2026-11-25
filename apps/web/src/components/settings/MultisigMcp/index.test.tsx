import { render, screen } from '@/tests/test-utils'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'
import { AppRoutes } from '@/config/routes'
import useOnceVisible from '@/hooks/useOnceVisible'
import MultisigMcp, { MULTISIG_MCP_SECTION_ID } from '.'

let mockMcpUrl = 'https://gateway-mcp.example.com/mcp'

jest.mock('@/config/constants.extra', () => ({
  ...jest.requireActual('@/config/constants.extra'),
  get MCP_URL() {
    return mockMcpUrl
  },
}))

jest.mock('@/hooks/useOnceVisible', () => ({ __esModule: true, default: jest.fn(() => false) }))

jest.mock('@/services/analytics', () => ({
  ...jest.requireActual('@/services/analytics'),
  trackEvent: jest.fn(),
}))

describe('MultisigMcp settings section', () => {
  beforeEach(() => {
    mockMcpUrl = 'https://gateway-mcp.example.com/mcp'
    jest.clearAllMocks()
    ;(useOnceVisible as jest.Mock).mockReturnValue(false)
  })

  it('renders nothing when MCP_URL is empty', () => {
    mockMcpUrl = ''
    const { container } = render(<MultisigMcp />)
    expect(container).toBeEmptyDOMElement()
    expect(trackEvent).not.toHaveBeenCalled()
  })

  it('renders the anchored section with the connect tabs and a link to the page', () => {
    const { container } = render(<MultisigMcp />)
    expect(container.querySelector(`#${MULTISIG_MCP_SECTION_ID}`)).toBeInTheDocument()
    expect(screen.getAllByRole('tab').length).toBeGreaterThan(0)
    expect(screen.getByRole('link', { name: 'Learn more' })).toHaveAttribute('href', AppRoutes.multisigMcp)
  })

  it('tracks the section view only once it is visible', () => {
    const { rerender } = render(<MultisigMcp />)
    expect(trackEvent).not.toHaveBeenCalledWith(MULTISIG_MCP_EVENTS.SECTION_VIEWED)
    ;(useOnceVisible as jest.Mock).mockReturnValue(true)
    rerender(<MultisigMcp />)
    expect(trackEvent).toHaveBeenCalledWith(MULTISIG_MCP_EVENTS.SECTION_VIEWED)
  })
})
