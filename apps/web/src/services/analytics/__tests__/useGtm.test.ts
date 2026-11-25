import { sendGAEvent } from '@next/third-parties/google'
import { renderHook } from '@/tests/test-utils'
import useGtm from '../useGtm'

jest.mock('@next/third-parties/google', () => ({
  sendGAEvent: jest.fn(),
}))

jest.mock('../useMetaEvents', () => ({
  __esModule: true,
  default: jest.fn(),
}))

const pageViews = () =>
  (sendGAEvent as jest.Mock).mock.calls
    .filter(([, eventName]) => eventName === 'page_view')
    .map(([, , data]) => data as { page_location: string; page_path: string })

describe('useGtm', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('tracks the page view without the URL fragment', () => {
    renderHook(() => useGtm(), {
      routerProps: {
        pathname: '/private-queue/import',
        asPath: '/private-queue/import?chain=eth#v1.secretpayload',
      },
    })

    const [pageView] = pageViews()
    expect(pageView.page_location).toBe(`${window.location.origin}/private-queue/import?chain=eth`)
    expect(pageView.page_path).toBe('/private-queue/import')
    expect(JSON.stringify((sendGAEvent as jest.Mock).mock.calls)).not.toContain('secretpayload')
  })

  it('keeps the query of paths without a fragment', () => {
    renderHook(() => useGtm(), {
      routerProps: { pathname: '/home', asPath: '/home?safe=eth:0x1' },
    })

    expect(pageViews()[0].page_location).toBe(`${window.location.origin}/home?safe=eth:0x1`)
  })
})
