import { act, renderHook } from '@testing-library/react'
import { FEATURES } from '@safe-global/utils/utils/chains'
import { useHasFeature } from '@/hooks/useChains'
import useLocalStorage from '@/services/local-storage/useLocalStorage'
import { HINTS_DEV_OVERRIDE_KEY, useHintsDevOverride, useIsHintsEnabled } from './useIsHintsEnabled'

jest.mock('@/hooks/useChains', () => ({ useHasFeature: jest.fn() }))

const mockConstants = { IS_PRODUCTION: false }
jest.mock('@/config/constants', () => ({
  ...jest.requireActual('@/config/constants'),
  get IS_PRODUCTION() {
    return mockConstants.IS_PRODUCTION
  },
}))

type Flag = boolean | undefined

const mockFlag = (flag: Flag) =>
  (useHasFeature as jest.Mock).mockImplementation((feature: FEATURES) =>
    feature === FEATURES.FEATURE_HINTS ? flag : undefined,
  )

const setOverride = (value: unknown) => {
  const { result } = renderHook(() => useLocalStorage<unknown>(HINTS_DEV_OVERRIDE_KEY))
  act(() => result.current[1](value))
}

const run = (): Flag => renderHook(() => useIsHintsEnabled()).result.current

describe('useIsHintsEnabled', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    setOverride(undefined)
    mockConstants.IS_PRODUCTION = false
  })

  it.each([
    [true, true],
    [false, false],
    [undefined, undefined],
  ] as [Flag, Flag][])('follows the FEATURE_HINTS chain flag (%s -> %s)', (flag, expected) => {
    mockFlag(flag)

    expect(run()).toBe(expected)
    expect(useHasFeature).toHaveBeenCalledWith(FEATURES.FEATURE_HINTS)
  })

  it.each([false, undefined] as Flag[])('the dev override enables hints when the flag is %s', (flag) => {
    mockFlag(flag)
    setOverride(true)

    expect(run()).toBe(true)
  })

  it('ignores an override that is not true', () => {
    mockFlag(false)
    setOverride('yes')

    expect(run()).toBe(false)
  })

  it('ignores the dev override in production builds', () => {
    mockConstants.IS_PRODUCTION = true
    mockFlag(false)
    setOverride(true)

    expect(run()).toBe(false)
  })

  it('keeps the chain flag in production builds', () => {
    mockConstants.IS_PRODUCTION = true
    mockFlag(true)

    expect(run()).toBe(true)
  })

  it('the dev override setter switches hints on and off', () => {
    mockFlag(false)
    const { result } = renderHook(() => ({ override: useHintsDevOverride(), isEnabled: useIsHintsEnabled() }))

    act(() => result.current.override[1](true))
    expect(result.current.override[0]).toBe(true)
    expect(result.current.isEnabled).toBe(true)

    act(() => result.current.override[1](false))
    expect(result.current.override[0]).toBe(false)
    expect(result.current.isEnabled).toBe(false)
  })

  it('reports the dev override as off in production builds', () => {
    mockConstants.IS_PRODUCTION = true
    setOverride(true)

    expect(renderHook(() => useHintsDevOverride()).result.current[0]).toBe(false)
  })
})
