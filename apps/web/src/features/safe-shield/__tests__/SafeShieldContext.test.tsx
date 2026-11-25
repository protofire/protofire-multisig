import { renderHook, waitFor, act } from '@/tests/test-utils'
import { SafeShieldProvider, useSafeShield } from '../SafeShieldContext'
import { SafeStatus, Severity, StatusGroup, ThreatStatus } from '@safe-global/utils/features/safe-shield/types'
import type { SafeTransaction } from '@safe-global/types-kit'
import { SafeTxContext } from '@/components/tx-flow/SafeTxProvider'
import type { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { makeStore } from '@/store'
import { http } from 'msw'
import { server } from '@/tests/server'

jest.mock('@/hooks/useChains', () => ({
  __esModule: true,
  default: jest.fn(() => ({ configs: [] })),
  useHasFeature: jest.fn(() => false),
  useCurrentChain: jest.fn(() => ({ chainId: '1' })),
}))

jest.mock('../hooks', () => ({
  useRecipientAnalysis: jest.fn(() => undefined),
  useCounterpartyAnalysis: jest.fn(() => ({
    recipient: [undefined, undefined, false],
    contract: [undefined, undefined, false],
  })),
  useThreatAnalysis: jest.fn(),
}))

// Mock new dependencies for untrusted Safe check
jest.mock('@/hooks/useIsTrustedSafe', () => ({
  __esModule: true,
  default: jest.fn(() => true), // Trusted by default to avoid triggering untrusted warning in existing tests
}))

jest.mock('@/hooks/useSafeInfo', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    safe: {
      chainId: '1',
      owners: [],
      threshold: 1,
      version: '1.4.1',
      deployed: true,
      address: { value: '0x1234567890123456789012345678901234567890' },
    },
    safeAddress: '0x1234567890123456789012345678901234567890',
  })),
}))

jest.mock('@/features/myAccounts', () => ({
  useTrustSafe: jest.fn(() => ({ trustSafe: jest.fn() })),
}))

jest.mock('@/features/erc7730', () => ({
  ClearSigningLookupProvider: jest.fn(({ children }: { children: ReactNode }) => children),
}))

const mockSafeTxContextValue = {
  safeTx: undefined,
  setSafeTx: jest.fn(),
  setSafeMessage: jest.fn(),
  setSafeTxError: jest.fn(),
  setNonce: jest.fn(),
  setNonceNeeded: jest.fn(),
  setSafeTxGas: jest.fn(),
  setTxOrigin: jest.fn(),
  isReadOnly: false,
}

const mockUseThreatAnalysis = jest.requireMock('../hooks').useThreatAnalysis
const mockUseHasFeature = jest.requireMock('@/hooks/useChains').useHasFeature
const mockUseIsTrustedSafe = jest.requireMock('@/hooks/useIsTrustedSafe').default
const mockClearSigningLookupProvider = jest.requireMock('@/features/erc7730').ClearSigningLookupProvider
const mockedHooks = jest.requireMock('../hooks')
const actualHooks = jest.requireActual('../hooks')

const buildSafeTransaction = (data: string): SafeTransaction => ({
  addSignature: jest.fn(),
  encodedSignatures: jest.fn(),
  getSignature: jest.fn(),
  signatures: new Map(),
  data: {
    to: '0x00000000000000000000000000000000000000aa',
    value: '0',
    data,
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    nonce: 0,
  },
})

const buildThreatResult = (severity: Severity) => [
  {
    [StatusGroup.THREAT]: [
      {
        severity,
        type: ThreatStatus.MALICIOUS,
        title: `${severity} threat detected`,
        description: 'Test threat',
      },
    ],
  },
  undefined,
  false,
]

describe('SafeShieldContext', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockUseHasFeature.mockReturnValue(false)
  })

  it('should require risk confirmation for critical threats', async () => {
    mockUseThreatAnalysis.mockReturnValue(buildThreatResult(Severity.CRITICAL))

    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={makeStore(undefined, { skipBroadcast: true })}>
        <SafeTxContext.Provider value={mockSafeTxContextValue}>
          <SafeShieldProvider>{children}</SafeShieldProvider>
        </SafeTxContext.Provider>
      </Provider>
    )

    const { result } = renderHook(() => useSafeShield(), { wrapper })

    const tx = buildSafeTransaction('0x1234')
    act(() => {
      result.current.setSafeTx(tx)
    })

    await waitFor(
      () => {
        expect(result.current.needsRiskConfirmation).toBe(true)
        expect(result.current.isRiskConfirmed).toBe(false)
      },
      { timeout: 3000 },
    )
  })

  it('should not require risk confirmation for OK threats', async () => {
    mockUseThreatAnalysis.mockReturnValue(buildThreatResult(Severity.OK))

    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={makeStore(undefined, { skipBroadcast: true })}>
        <SafeTxContext.Provider value={mockSafeTxContextValue}>
          <SafeShieldProvider>{children}</SafeShieldProvider>
        </SafeTxContext.Provider>
      </Provider>
    )

    const { result } = renderHook(() => useSafeShield(), { wrapper })

    const tx = buildSafeTransaction('0x1234')
    act(() => {
      result.current.setSafeTx(tx)
    })

    await waitFor(
      () => {
        expect(result.current.needsRiskConfirmation).toBe(false)
      },
      { timeout: 3000 },
    )
  })

  it('should not require risk confirmation on Tron', async () => {
    mockUseHasFeature.mockReturnValue(true)
    mockUseThreatAnalysis.mockReturnValue(buildThreatResult(Severity.CRITICAL))

    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={makeStore(undefined, { skipBroadcast: true })}>
        <SafeTxContext.Provider value={mockSafeTxContextValue}>
          <SafeShieldProvider>{children}</SafeShieldProvider>
        </SafeTxContext.Provider>
      </Provider>
    )

    const { result } = renderHook(() => useSafeShield(), { wrapper })

    act(() => {
      result.current.setSafeTx(buildSafeTransaction('0x1234'))
    })

    await waitFor(() => {
      expect(result.current.needsRiskConfirmation).toBe(false)
    })
  })

  it('keeps risk confirmation enabled while the chain feature is unresolved', async () => {
    mockUseHasFeature.mockReturnValue(undefined)
    mockUseThreatAnalysis.mockReturnValue(buildThreatResult(Severity.CRITICAL))

    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={makeStore(undefined, { skipBroadcast: true })}>
        <SafeTxContext.Provider value={mockSafeTxContextValue}>
          <SafeShieldProvider>{children}</SafeShieldProvider>
        </SafeTxContext.Provider>
      </Provider>
    )

    const { result } = renderHook(() => useSafeShield(), { wrapper })

    act(() => {
      result.current.setSafeTx(buildSafeTransaction('0x1234'))
    })

    await waitFor(() => {
      expect(result.current.needsRiskConfirmation).toBe(true)
    })
  })

  it('should reset risk confirmation when transaction changes', async () => {
    mockUseThreatAnalysis.mockReturnValue(buildThreatResult(Severity.CRITICAL))

    const wrapper = ({ children }: { children: ReactNode }) => (
      <Provider store={makeStore(undefined, { skipBroadcast: true })}>
        <SafeTxContext.Provider value={mockSafeTxContextValue}>
          <SafeShieldProvider>{children}</SafeShieldProvider>
        </SafeTxContext.Provider>
      </Provider>
    )

    const { result } = renderHook(() => useSafeShield(), { wrapper })

    const tx1 = buildSafeTransaction('0x1234')
    act(() => {
      result.current.setSafeTx(tx1)
    })

    await waitFor(() => {
      expect(result.current.needsRiskConfirmation).toBe(true)
    })

    act(() => {
      result.current.setIsRiskConfirmed(true)
    })

    expect(result.current.isRiskConfirmed).toBe(true)

    const tx2 = buildSafeTransaction('0x5678')
    act(() => {
      result.current.setSafeTx(tx2)
    })

    await waitFor(() => {
      expect(result.current.isRiskConfirmed).toBe(false)
    })
  })

  describe('isDisabled', () => {
    const recipient = '0x00000000000000000000000000000000000000bb'
    let requestedUrls: string[]

    const renderShield = (isDisabled?: boolean) => {
      const safeTx = buildSafeTransaction('0x1234')
      const wrapper = ({ children }: { children: ReactNode }) => (
        <Provider store={makeStore(undefined, { skipBroadcast: true })}>
          <SafeTxContext.Provider value={{ ...mockSafeTxContextValue, safeTx }}>
            <SafeShieldProvider isDisabled={isDisabled}>{children}</SafeShieldProvider>
          </SafeTxContext.Provider>
        </Provider>
      )
      const rendered = renderHook(() => useSafeShield(), { wrapper })
      act(() => {
        rendered.result.current.setSafeTx(safeTx)
        rendered.result.current.setRecipientAddresses([recipient])
      })
      return rendered
    }

    const waitForAnalyzers = () => act(() => new Promise((resolve) => setTimeout(resolve, 700)))

    const securityRequests = () => requestedUrls.filter((url) => url.includes('/security/'))

    beforeEach(() => {
      requestedUrls = []
      server.use(
        http.all('*', ({ request }) => {
          requestedUrls.push(request.url)
        }),
      )
      mockedHooks.useRecipientAnalysis.mockImplementation(actualHooks.useRecipientAnalysis)
      mockedHooks.useCounterpartyAnalysis.mockImplementation(actualHooks.useCounterpartyAnalysis)
      mockUseThreatAnalysis.mockImplementation(actualHooks.useThreatAnalysis)
    })

    afterEach(() => {
      mockedHooks.useRecipientAnalysis.mockImplementation(() => undefined)
      mockedHooks.useCounterpartyAnalysis.mockImplementation(() => ({
        recipient: [undefined, undefined, false],
        contract: [undefined, undefined, false],
      }))
      mockUseThreatAnalysis.mockReset()
      mockUseIsTrustedSafe.mockReturnValue(true)
    })

    it('requests the security analysis when enabled', async () => {
      renderShield()
      await waitForAnalyzers()

      expect(securityRequests().length).toBeGreaterThan(0)
    })

    it('does not request the security analysis for a set safeTx and recipients', async () => {
      renderShield(true)
      await waitForAnalyzers()

      expect(securityRequests()).toEqual([])
    })

    it('keeps the local untrusted Safe check without requesting the security analysis', async () => {
      mockUseIsTrustedSafe.mockReturnValue(false)

      const { result } = renderShield(true)
      await waitForAnalyzers()

      expect(result.current.safeAnalysis?.type).toBe(SafeStatus.UNTRUSTED)
      expect(result.current.needsRiskConfirmation).toBe(true)
      expect(result.current.isRiskConfirmed).toBe(false)
      expect(securityRequests()).toEqual([])

      act(() => result.current.setIsRiskConfirmed(true))
      expect(result.current.isRiskConfirmed).toBe(true)
    })

    it('does not require risk confirmation for a trusted Safe', () => {
      const { result } = renderShield(true)

      expect(result.current.safeAnalysis).toBeNull()
      expect(result.current.needsRiskConfirmation).toBe(false)
    })

    it('does not mount the clear signing lookup provider', () => {
      renderShield(true)

      expect(mockClearSigningLookupProvider).not.toHaveBeenCalled()
    })
  })
})
