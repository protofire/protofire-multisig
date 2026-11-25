import { fireEvent, render, screen } from '@/tests/test-utils'
import { trackEvent } from '@/services/analytics'
import { MULTISIG_MCP_EVENTS } from '@/services/analytics/events/multisigMcp'
import { MultisigMcpBanner } from './MultisigMcpBanner'

jest.mock('@/config/constants.extra', () => ({
  ...jest.requireActual('@/config/constants.extra'),
  MCP_URL: 'https://gateway-mcp.example.com/mcp',
}))

jest.mock('@/services/analytics', () => ({
  ...jest.requireActual('@/services/analytics'),
  trackEvent: jest.fn(),
}))

describe('MultisigMcpBanner', () => {
  beforeEach(() => jest.clearAllMocks())

  it('opens the Multisig MCP dialog and tracks it', () => {
    render(<MultisigMcpBanner onDismiss={jest.fn()} />)

    fireEvent.click(screen.getByRole('button', { name: /set up/i }))

    expect(screen.getByRole('dialog')).toHaveTextContent('Multisig MCP')
    expect(trackEvent).toHaveBeenCalledWith(expect.objectContaining(MULTISIG_MCP_EVENTS.OPEN_FROM_BANNER), undefined)
  })

  it('dismisses and tracks the dismissal', () => {
    const onDismiss = jest.fn()
    const { container } = render(<MultisigMcpBanner onDismiss={onDismiss} />)

    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(onDismiss).toHaveBeenCalled()
    expect(trackEvent).toHaveBeenCalledWith(expect.objectContaining(MULTISIG_MCP_EVENTS.HIDE_DASHBOARD_BANNER))
    expect(container.textContent).not.toMatch(/safe/i)
  })
})
