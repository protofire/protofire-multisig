import { act, renderHook } from '@testing-library/react'
import { faker } from '@faker-js/faker'
import useChainId from '@/hooks/useChainId'
import useSafeInfo from '@/hooks/useSafeInfo'
import { getHintsState, resetHintsStorage, selectVisitCount } from '../services/hintStorage'
import { useIsHintsEnabled } from './useIsHintsEnabled'
import { useTrackSafeVisit } from './useTrackSafeVisit'

jest.mock('@/hooks/useChainId', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('@/hooks/useSafeInfo', () => ({ __esModule: true, default: jest.fn() }))
jest.mock('./useIsHintsEnabled', () => ({ useIsHintsEnabled: jest.fn() }))

const CHAIN_ID = '1'

const mockSafe = (safeAddress: string, safeLoaded = true) =>
  (useSafeInfo as jest.Mock).mockReturnValue({ safeAddress, safeLoaded })

const visitsOf = (safeAddress: string) => selectVisitCount(getHintsState(), CHAIN_ID, safeAddress)

describe('useTrackSafeVisit', () => {
  const safeAddress = faker.finance.ethereumAddress()

  beforeEach(() => {
    jest.clearAllMocks()
    act(() => resetHintsStorage())
    ;(useChainId as jest.Mock).mockReturnValue(CHAIN_ID)
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(true)
    mockSafe(safeAddress)
  })

  it('counts a visit when a Safe is open', () => {
    renderHook(() => useTrackSafeVisit())

    expect(visitsOf(safeAddress)).toBe(1)
  })

  it('counts each Safe only once per page load', () => {
    const otherSafe = faker.finance.ethereumAddress()
    const { rerender, unmount } = renderHook(() => useTrackSafeVisit())

    mockSafe(otherSafe)
    rerender()
    mockSafe(safeAddress)
    rerender()
    unmount()
    renderHook(() => useTrackSafeVisit())

    expect(visitsOf(safeAddress)).toBe(1)
    expect(visitsOf(otherSafe)).toBe(1)
  })

  it('waits until the Safe is loaded', () => {
    mockSafe(safeAddress, false)
    const { rerender } = renderHook(() => useTrackSafeVisit())
    expect(visitsOf(safeAddress)).toBe(0)

    mockSafe(safeAddress)
    rerender()
    expect(visitsOf(safeAddress)).toBe(1)
  })

  it('counts nothing without an open Safe', () => {
    mockSafe('', false)
    renderHook(() => useTrackSafeVisit())

    expect(getHintsState().visits).toEqual({})
  })

  it.each([false, undefined])('counts nothing when hints are %s', (enabled) => {
    ;(useIsHintsEnabled as jest.Mock).mockReturnValue(enabled)
    renderHook(() => useTrackSafeVisit())

    expect(visitsOf(safeAddress)).toBe(0)
  })
})
