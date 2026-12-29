import { render, screen } from '@/tests/test-utils'
import useChainId from '@/hooks/useChainId'
import SponsoredDivider from '.'

jest.mock('@/hooks/useChainId')

const mockUseChainId = useChainId as jest.Mock

describe('SponsoredDivider', () => {
  it('replaces the divider with the sponsor label on Ethereum Classic', () => {
    mockUseChainId.mockReturnValue('61')
    render(<SponsoredDivider />)

    const link = screen.getByRole('link', { name: 'Classix' })
    expect(link).toHaveAttribute('href', 'https://classix.dev')
    expect(link).toHaveAttribute('target', '_blank')
    expect(link.getAttribute('rel')?.split(' ').sort()).toEqual(['noopener', 'noreferrer'])
    expect(screen.getByTestId('sidebar-sponsor')).toHaveTextContent('Sponsored by Classix')
    expect(screen.queryByRole('separator')).not.toBeInTheDocument()
  })

  it.each(['1', '63', undefined])('renders only the plain divider when the chain is %s', (chainId) => {
    mockUseChainId.mockReturnValue(chainId)
    render(<SponsoredDivider />)

    expect(screen.getByRole('separator')).toBeInTheDocument()
    expect(screen.queryByText(/Sponsored by/)).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('follows network changes', () => {
    mockUseChainId.mockReturnValue('1')
    const { rerender } = render(<SponsoredDivider />)
    expect(screen.queryByTestId('sidebar-sponsor')).not.toBeInTheDocument()

    mockUseChainId.mockReturnValue('61')
    rerender(<SponsoredDivider />)
    expect(screen.getByTestId('sidebar-sponsor')).toBeInTheDocument()

    mockUseChainId.mockReturnValue('1')
    rerender(<SponsoredDivider />)
    expect(screen.queryByTestId('sidebar-sponsor')).not.toBeInTheDocument()
    expect(screen.getByRole('separator')).toBeInTheDocument()
  })
})
