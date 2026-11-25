import { fireEvent, render, screen } from '@/tests/test-utils'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'
import ConnectMcp from './ConnectMcp'

const TEST_MCP_URL = 'https://gateway-mcp.example.com/mcp'
let mockMcpUrl = TEST_MCP_URL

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

const JSON_CONFIG = JSON.stringify({ mcpServers: { multisig: { url: TEST_MCP_URL } } }, null, 2)

const EXPECTED = {
  'Claude Code': `claude mcp add --transport http multisig ${TEST_MCP_URL}`,
  'Claude.ai': TEST_MCP_URL,
  Cursor: JSON_CONFIG,
  'VS Code': JSON.stringify({ servers: { multisig: { type: 'http', url: TEST_MCP_URL } } }, null, 2),
  Codex: `codex mcp add multisig --url ${TEST_MCP_URL}`,
  Other: JSON_CONFIG,
}

describe('ConnectMcp', () => {
  const writeText = jest.fn(() => Promise.resolve())

  beforeEach(() => {
    mockMcpUrl = TEST_MCP_URL
    jest.clearAllMocks()
    Object.assign(navigator, { clipboard: { writeText } })
  })

  it('renders nothing when MCP_URL is empty', () => {
    mockMcpUrl = ''
    const { container } = render(<ConnectMcp />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows a tab per client', () => {
    render(<ConnectMcp />)
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(Object.keys(EXPECTED))
  })

  it.each(Object.entries(EXPECTED))('copies the %s config and tracks the copy', (client, expected) => {
    render(<ConnectMcp />)
    fireEvent.click(screen.getByRole('tab', { name: client }))
    expect(screen.getByTestId('multisig-mcp-config').textContent).toBe(expected)

    fireEvent.click(screen.getByRole('button', { name: 'Copy to clipboard' }))
    expect(writeText).toHaveBeenCalledWith(expected)
    expect(trackEvent).toHaveBeenCalledWith({ ...MULTISIG_MCP_EVENTS.COPY_CONFIG, label: client })
  })

  it('links Cursor one-click install to the server URL', () => {
    render(<ConnectMcp />)
    fireEvent.click(screen.getByRole('tab', { name: 'Cursor' }))
    const href = new URL(screen.getByRole('link', { name: 'Add to Cursor' }).getAttribute('href') ?? '')

    expect(href.protocol).toBe('cursor:')
    expect(href.searchParams.get('name')).toBe('multisig')
    expect(JSON.parse(atob(href.searchParams.get('config') ?? ''))).toEqual({ url: TEST_MCP_URL })
  })

  it('links VS Code one-click install to the server URL and tracks it', () => {
    render(<ConnectMcp />)
    fireEvent.click(screen.getByRole('tab', { name: 'VS Code' }))
    const link = screen.getByRole('link', { name: 'Add to VS Code' })
    const [scheme, query] = (link.getAttribute('href') ?? '').split('?')

    expect(scheme).toBe('vscode:mcp/install')
    expect(JSON.parse(decodeURIComponent(query))).toEqual({ name: 'multisig', type: 'http', url: TEST_MCP_URL })
    fireEvent.click(link)
    expect(trackEvent).toHaveBeenCalledWith({ ...MULTISIG_MCP_EVENTS.ONE_CLICK_INSTALL, label: 'VS Code' })
  })

  it('never says Safe in the copy', () => {
    const { container } = render(<ConnectMcp />)
    for (const client of Object.keys(EXPECTED)) {
      fireEvent.click(screen.getByRole('tab', { name: client }))
      expect(container.textContent).not.toMatch(/safe/i)
    }
  })
})
