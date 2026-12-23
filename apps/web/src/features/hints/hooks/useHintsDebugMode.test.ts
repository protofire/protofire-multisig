import { act, renderHook } from '@testing-library/react'
import useLocalStorage from '@/services/local-storage/useLocalStorage'
import { HINTS_DEBUG_MODE_KEY, useHintsDebugMode } from './useHintsDebugMode'

const mockConstants = { IS_PRODUCTION: false }
jest.mock('@/config/constants', () => ({
  ...jest.requireActual('@/config/constants'),
  get IS_PRODUCTION() {
    return mockConstants.IS_PRODUCTION
  },
}))

const setStored = (value: unknown) => {
  const { result } = renderHook(() => useLocalStorage<unknown>(HINTS_DEBUG_MODE_KEY))
  act(() => result.current[1](value))
}

describe('useHintsDebugMode', () => {
  beforeEach(() => {
    setStored(undefined)
    mockConstants.IS_PRODUCTION = false
  })

  it('is off by default', () => {
    expect(renderHook(() => useHintsDebugMode()).result.current[0]).toBe(false)
  })

  it('can be switched on and off', () => {
    const { result } = renderHook(() => useHintsDebugMode())

    act(() => result.current[1](true))
    expect(result.current[0]).toBe(true)

    act(() => result.current[1](false))
    expect(result.current[0]).toBe(false)
  })

  it('ignores a stored value that is not true', () => {
    setStored('yes')

    expect(renderHook(() => useHintsDebugMode()).result.current[0]).toBe(false)
  })

  it('is unavailable in production builds', () => {
    mockConstants.IS_PRODUCTION = true
    setStored(true)

    expect(renderHook(() => useHintsDebugMode()).result.current[0]).toBe(false)
  })
})
