import { render, screen } from '@/tests/test-utils'
import type { NewsCarouselProps } from '@/components/dashboard/NewsCarousel'
import { multisigMcpBannerID } from '@/components/dashboard/NewsCarousel/banners/MultisigMcpBanner'
import Dashboard from '.'

let mockMcpUrl = ''

jest.mock('@/config/constants.extra', () => ({
  ...jest.requireActual('@/config/constants.extra'),
  get MCP_URL() {
    return mockMcpUrl
  },
}))

jest.mock('@/components/dashboard/NewsCarousel', () => ({
  __esModule: true,
  default: ({ banners }: NewsCarouselProps) => <div data-testid="carousel">{banners.map((b) => b.id).join(',')}</div>,
}))

jest.mock('@/components/dashboard/Overview/Overview', () => () => null)
jest.mock('@/components/dashboard/FirstSteps', () => () => null)
jest.mock('@/components/dashboard/ActionRequiredPanel', () => ({ ActionRequiredPanel: () => null }))

describe('Dashboard news carousel', () => {
  it('omits the AI agents banner when MCP_URL is empty', () => {
    mockMcpUrl = ''
    render(<Dashboard />)
    expect(screen.getByTestId('carousel').textContent).not.toContain(multisigMcpBannerID)
  })

  it('includes the AI agents banner when MCP_URL is set', () => {
    mockMcpUrl = 'https://gateway-mcp.example.com/mcp'
    render(<Dashboard />)
    expect(screen.getByTestId('carousel').textContent).toContain(multisigMcpBannerID)
  })
})
