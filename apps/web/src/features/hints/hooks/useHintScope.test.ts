import { renderHook } from '@testing-library/react'
import { faker } from '@faker-js/faker'
import useChainId from '@/hooks/useChainId'
import useSafeInfo from '@/hooks/useSafeInfo'
import useWallet, { useSigner } from '@/hooks/wallets/useWallet'
import { useHintScope } from './useHintScope'

jest.mock('@/hooks/useChainId', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/hooks/useSafeInfo', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/hooks/wallets/useWallet', () => ({ __esModule: true, default: jest.fn(), useSigner: jest.fn() }))

describe('useHintScope', () => {
  const safeAddress = faker.finance.ethereumAddress()

  beforeEach(() => {
    jest.clearAllMocks()
    ;(useChainId as jest.Mock).mockReturnValue('1')
    ;(useSafeInfo as jest.Mock).mockReturnValue({ safeAddress })
    ;(useSigner as jest.Mock).mockReturnValue(null)
    ;(useWallet as jest.Mock).mockReturnValue(null)
  })

  it('prefers the signer address over the wallet address', () => {
    const signer = faker.finance.ethereumAddress()
    ;(useSigner as jest.Mock).mockReturnValue({ address: signer })
    ;(useWallet as jest.Mock).mockReturnValue({ address: faker.finance.ethereumAddress() })

    const { result } = renderHook(() => useHintScope())

    expect(result.current).toEqual({ chainId: '1', safeAddress, signerAddress: signer })
  })

  it('falls back to the wallet address, then to no signer', () => {
    const wallet = faker.finance.ethereumAddress()
    ;(useWallet as jest.Mock).mockReturnValue({ address: wallet })
    expect(renderHook(() => useHintScope()).result.current.signerAddress).toBe(wallet)
    ;(useWallet as jest.Mock).mockReturnValue(null)
    expect(renderHook(() => useHintScope()).result.current.signerAddress).toBeUndefined()
  })

  it('keeps the same object while inputs do not change', () => {
    const { result, rerender } = renderHook(() => useHintScope())
    const first = result.current

    rerender()

    expect(result.current).toBe(first)
  })
})
