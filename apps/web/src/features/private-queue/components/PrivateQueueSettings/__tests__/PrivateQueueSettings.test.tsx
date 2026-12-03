import { fireEvent, render, screen } from '@/tests/test-utils'
import { extendedSafeInfoBuilder } from '@/tests/builders/safe'
import { getStoreInstance, type RootState } from '@/store'
import { selectPrivateQueueMode } from '../../../store'
import { privateSafeKey } from '../../../utils/safeKey'
import PrivateQueueSettings from '../index'

const DESCRIPTION =
  'New transactions are not sent to our servers. You pass them to co-owners as private links. Every co-owner must turn this on by switching on the toggle below.'

const renderSettings = (overrides: { deployed?: boolean; version?: string | null } = {}, isLinksMode = false) => {
  const safe = extendedSafeInfoBuilder()
    .with({ chainId: '1', deployed: true, version: '1.4.1', ...overrides })
    .build()

  render(<PrivateQueueSettings />, {
    initialReduxState: {
      safeInfo: { data: safe, loading: false, loaded: true },
      privateQueue: { modes: isLinksMode ? { [privateSafeKey('1', safe.address.value)]: 'links' } : {}, txs: {} },
    } as unknown as Partial<RootState>,
  })

  const mode = () => selectPrivateQueueMode(getStoreInstance().getState(), '1', safe.address.value)
  return { mode }
}

const toggle = () => screen.getByLabelText('Private queue')

describe('PrivateQueueSettings', () => {
  it('shows the description and turns the private queue on and off', () => {
    const { mode } = renderSettings()

    expect(screen.getByText(DESCRIPTION)).toBeInTheDocument()
    expect(screen.getByTestId('private-queue-settings')).toHaveAttribute('data-dd-privacy', 'hidden')
    expect(toggle()).not.toBeChecked()

    fireEvent.click(toggle())
    expect(mode()).toBe('links')
    expect(toggle()).toBeChecked()

    fireEvent.click(toggle())
    expect(mode()).toBe('off')
  })

  it('is disabled for an undeployed Safe', () => {
    renderSettings({ deployed: false })

    expect(toggle()).toBeDisabled()
  })

  it.each(['1.1.1', null])('is disabled for Safe version %s', (version) => {
    renderSettings({ version })

    expect(toggle()).toBeDisabled()
  })

  it('lets an unsupported Safe that is already in links mode turn it off', () => {
    const { mode } = renderSettings({ version: '1.1.1' }, true)

    expect(toggle()).toBeEnabled()
    fireEvent.click(toggle())
    expect(mode()).toBe('off')
    expect(toggle()).toBeDisabled()
  })
})
