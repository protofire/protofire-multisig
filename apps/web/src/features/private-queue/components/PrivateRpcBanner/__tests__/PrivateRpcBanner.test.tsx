import { render, screen } from '@/tests/test-utils'
import type { RootState } from '@/store'
import { initialState as settingsInitialState } from '@/store/settingsSlice'
import { AppRoutes } from '@/config/routes'
import PrivateRpcBanner from '../index'

const BANNER_TEXT =
  'To execute transactions privately, we recommend setting your own RPC for this network in Settings → Environment variables.'

const renderBanner = (rpc: Record<string, string>) =>
  render(<PrivateRpcBanner chainId="1" />, {
    routerProps: { query: { safe: 'eth:0xA77DE01e157f9f57C7c4A326eeE9C4874D0598b6' } },
    initialReduxState: {
      settings: { ...settingsInitialState, env: { ...settingsInitialState.env, rpc } },
    } as unknown as Partial<RootState>,
  })

describe('PrivateRpcBanner', () => {
  it('is visible when the network has no custom RPC', () => {
    renderBanner({})

    expect(
      screen.getByText((_, element) => element?.tagName === 'P' && element.textContent === BANNER_TEXT),
    ).toBeVisible()
    const link = screen.getByRole('link', { name: 'Settings → Environment variables' })
    expect(link.getAttribute('href')).toContain(AppRoutes.settings.environmentVariables)
    expect(screen.getByTestId('private-rpc-banner')).toHaveAttribute('data-dd-privacy', 'hidden')
    expect(screen.getByTestId('private-rpc-banner')).toHaveClass('MuiAlert-standardInfo')
  })

  it('is visible when only another network has a custom RPC', () => {
    renderBanner({ '100': 'https://rpc.gnosis.example' })

    expect(screen.getByTestId('private-rpc-banner')).toBeInTheDocument()
  })

  it('is hidden when the network has a custom RPC', () => {
    renderBanner({ '1': 'https://rpc.example' })

    expect(screen.queryByTestId('private-rpc-banner')).not.toBeInTheDocument()
  })
})
