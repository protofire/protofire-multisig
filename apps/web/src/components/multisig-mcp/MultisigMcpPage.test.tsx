import { render, screen } from '@/tests/test-utils'
import MultisigMcpPage from './MultisigMcpPage'

let mockMcpUrl = 'https://gateway-mcp.example.com/mcp'

jest.mock('@/config/constants.extra', () => ({
  ...jest.requireActual('@/config/constants.extra'),
  get MCP_URL() {
    return mockMcpUrl
  },
}))

describe('MultisigMcpPage', () => {
  beforeEach(() => {
    mockMcpUrl = 'https://gateway-mcp.example.com/mcp'
  })

  it('says the feature is unavailable when MCP_URL is empty', () => {
    mockMcpUrl = ''
    render(<MultisigMcpPage />)
    expect(screen.getByText(/not available/i)).toBeInTheDocument()
  })

  it('renders every section and the read-only tools', () => {
    render(<MultisigMcpPage />)
    for (const title of ['Connect', 'What you can ask', "Why it's safe", 'How it works', 'Tools', 'FAQ']) {
      expect(screen.getByRole('heading', { name: title })).toBeInTheDocument()
    }
    expect(screen.getByText('decode_calldata')).toBeInTheDocument()
  })
})
