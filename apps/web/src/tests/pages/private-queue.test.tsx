import { act, render, screen } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import ImportPrivateTransactionPage from '@/pages/private-queue/import'
import PrivateTransactionPage from '@/pages/transactions/private'

const UNAVAILABLE = 'Private queue is not available on this network.'

describe('private queue pages', () => {
  const initialUrl = window.location.href

  beforeEach(() => {
    jest.spyOn(useChains, 'default').mockReturnValue({ configs: [], isRuntimeData: true })
  })

  afterEach(() => {
    jest.restoreAllMocks()
    delete window.__safePrivateLink
    window.history.replaceState(null, '', initialUrl)
  })

  it('import page tells when the private queue is off for the link network and keeps no link in the URL', () => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(false)
    window.history.replaceState(null, '', '/private-queue/import?chain=eth#v1.secret')

    render(<ImportPrivateTransactionPage />)

    expect(screen.getByText(UNAVAILABLE)).toBeInTheDocument()
    expect(window.location.hash).toBe('')
  })

  it('import page strips a link pasted into the address bar of the open page', () => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(false)
    window.history.replaceState(null, '', '/private-queue/import?chain=eth')
    render(<ImportPrivateTransactionPage />)

    act(() => {
      window.history.replaceState(null, '', '/private-queue/import?chain=eth#v1.second')
      window.dispatchEvent(new HashChangeEvent('hashchange'))
    })

    expect(window.location.hash).toBe('')
    expect(window.__safePrivateLink).toBe('v1.second')
  })

  it.each([
    ['import', ImportPrivateTransactionPage],
    ['details', PrivateTransactionPage],
  ])('%s page shows a loader instead of the unavailable notice until the chain configs are fetched', (_, Page) => {
    jest.spyOn(useChains, 'default').mockReturnValue({ configs: [], isRuntimeData: false })
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(false)

    render(<Page />)

    expect(screen.queryByText(UNAVAILABLE)).not.toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toBeInTheDocument()
  })

  it('details page tells when the private queue is off for the network', () => {
    jest.spyOn(useChains, 'useHasFeature').mockReturnValue(false)

    render(<PrivateTransactionPage />)

    expect(screen.getByText(UNAVAILABLE)).toBeInTheDocument()
  })
})
