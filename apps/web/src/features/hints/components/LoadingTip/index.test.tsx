import { act, render, screen } from '@/tests/test-utils'
import { LOADING_TIP_DELAY_MS, LOADING_TIP_MIN_DISPLAY_MS } from '../../constants'
import { faker } from '@faker-js/faker'
import { useHintScope } from '../../hooks/useHintScope'
import { useHintsDebugMode } from '../../hooks/useHintsDebugMode'
import {
  getHintsState,
  getSessionInlineCount,
  getSessionShownHintIds,
  resetHintsStorage,
  selectLoadingTipShows,
} from '../../services/hintStorage'
import { HintPlacement, type Hint } from '../../types'
import LoadingTip, { type LoadingTipProps } from '.'

jest.mock('../../hooks/useHintScope', () => ({ useHintScope: jest.fn() }))
jest.mock('../../hooks/useHintsDebugMode', () => ({ useHintsDebugMode: jest.fn() }))

const CHAIN_ID = '1'
const SAFE_ADDRESS = faker.finance.ethereumAddress()

const getShows = () => selectLoadingTipShows(getHintsState(), CHAIN_ID, SAFE_ADDRESS)

const hint: Hint = {
  id: 'creation-tip',
  surface: 'loading',
  placement: HintPlacement.SAFE_CREATION_LOADING,
  priority: 1,
  isEligible: () => true,
  isSuppressed: () => false,
  title: 'Tip title',
  body: 'Tip body',
}

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms))

const isTipVisible = () => screen.queryByTestId('loading-tip') !== null

const setup = (props: Partial<Omit<LoadingTipProps, 'hint'>> = {}) => {
  const initial = { isLoading: true, hasUserActed: true, ...props }
  const view = render(<LoadingTip hint={hint} {...initial} />)
  const update = (next: Partial<Omit<LoadingTipProps, 'hint'>>) =>
    view.rerender(<LoadingTip hint={hint} {...initial} {...next} />)
  return { update }
}

describe('LoadingTip', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    act(() => resetHintsStorage())
    ;(useHintsDebugMode as jest.Mock).mockReturnValue([false, jest.fn()])
    ;(useHintScope as jest.Mock).mockReturnValue({
      chainId: CHAIN_ID,
      safeAddress: SAFE_ADDRESS,
      signerAddress: faker.finance.ethereumAddress(),
    })
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows nothing before the delay', () => {
    setup()

    advance(LOADING_TIP_DELAY_MS - 1)

    expect(isTipVisible()).toBe(false)
  })

  it('shows the tip once loading lasts longer than the delay', () => {
    setup()

    advance(LOADING_TIP_DELAY_MS)

    expect(isTipVisible()).toBe(true)
    expect(screen.getByText('Tip title')).toBeInTheDocument()
    expect(screen.getByText('Tip body')).toBeInTheDocument()
  })

  it('never shows the tip when loading finishes before the delay', () => {
    const { update } = setup()

    advance(LOADING_TIP_DELAY_MS - 1)
    update({ isLoading: false })
    advance(LOADING_TIP_DELAY_MS + LOADING_TIP_MIN_DISPLAY_MS)

    expect(isTipVisible()).toBe(false)
  })

  it('never shows the tip when the user did not act', () => {
    setup({ hasUserActed: false })

    advance(LOADING_TIP_DELAY_MS * 10)

    expect(isTipVisible()).toBe(false)
  })

  it('starts the delay when the user acts, not when loading starts', () => {
    const { update } = setup({ hasUserActed: false })

    advance(LOADING_TIP_DELAY_MS * 2)
    update({ hasUserActed: true })
    advance(LOADING_TIP_DELAY_MS - 1)
    expect(isTipVisible()).toBe(false)

    advance(1)
    expect(isTipVisible()).toBe(true)
  })

  it('keeps the tip visible for the minimum time after loading finishes', () => {
    const { update } = setup()

    advance(LOADING_TIP_DELAY_MS)
    advance(1000)
    update({ isLoading: false })

    advance(LOADING_TIP_MIN_DISPLAY_MS - 1000 - 1)
    expect(isTipVisible()).toBe(true)

    advance(1)
    expect(isTipVisible()).toBe(false)
  })

  it('hides the tip right away when loading finishes after the minimum time', () => {
    const { update } = setup()

    advance(LOADING_TIP_DELAY_MS + LOADING_TIP_MIN_DISPLAY_MS + 1000)
    expect(isTipVisible()).toBe(true)

    update({ isLoading: false })
    advance(0)

    expect(isTipVisible()).toBe(false)
  })

  it('stays visible when loading restarts during the minimum display', () => {
    const { update } = setup()

    advance(LOADING_TIP_DELAY_MS)
    update({ isLoading: false })
    advance(1000)
    update({ isLoading: true })
    advance(LOADING_TIP_MIN_DISPLAY_MS * 2)

    expect(isTipVisible()).toBe(true)
  })

  it('does not count towards the inline hint limits', () => {
    setup()

    advance(LOADING_TIP_DELAY_MS)

    expect(isTipVisible()).toBe(true)
    expect(getSessionInlineCount()).toBe(0)
    expect(getSessionShownHintIds()).toEqual([])
  })

  it('renders no buttons or links', () => {
    setup()

    advance(LOADING_TIP_DELAY_MS)

    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('reports visibility changes so the waiting screen can wait for the tip', () => {
    const onVisibleChange = jest.fn()
    const { update } = setup({ onVisibleChange })

    expect(onVisibleChange).toHaveBeenLastCalledWith(false)

    advance(LOADING_TIP_DELAY_MS)
    expect(onVisibleChange).toHaveBeenLastCalledWith(true)

    update({ isLoading: false })
    advance(LOADING_TIP_MIN_DISPLAY_MS)
    expect(onVisibleChange).toHaveBeenLastCalledWith(false)
  })

  it('reports the tip as hidden when it unmounts while visible', () => {
    const onVisibleChange = jest.fn()
    const view = render(<LoadingTip hint={hint} isLoading hasUserActed onVisibleChange={onVisibleChange} />)

    advance(LOADING_TIP_DELAY_MS)
    expect(onVisibleChange).toHaveBeenLastCalledWith(true)

    view.unmount()
    expect(onVisibleChange).toHaveBeenLastCalledWith(false)
  })

  describe('show count (rotation)', () => {
    it('does not count a show before the tip is visible', () => {
      setup()

      advance(LOADING_TIP_DELAY_MS - 1)

      expect(getShows()).toEqual({})
    })

    it('counts one show for the current Safe when the tip becomes visible', () => {
      setup()

      advance(LOADING_TIP_DELAY_MS)

      expect(getShows()).toEqual({ 'creation-tip': 1 })
    })

    it('does not count a tip that never became visible', () => {
      const { update } = setup()

      advance(LOADING_TIP_DELAY_MS - 1)
      update({ isLoading: false })
      advance(LOADING_TIP_DELAY_MS * 10)

      expect(getShows()).toEqual({})
    })

    it('counts once per mount, even when the tip reappears', () => {
      const { update } = setup()

      advance(LOADING_TIP_DELAY_MS)
      update({ isLoading: false })
      advance(LOADING_TIP_MIN_DISPLAY_MS)
      expect(isTipVisible()).toBe(false)

      update({ isLoading: true })
      advance(LOADING_TIP_DELAY_MS)
      expect(isTipVisible()).toBe(true)

      expect(getShows()).toEqual({ 'creation-tip': 1 })
    })

    it('counts again on a new mount', () => {
      const first = render(<LoadingTip hint={hint} isLoading hasUserActed />)
      advance(LOADING_TIP_DELAY_MS)
      first.unmount()

      render(<LoadingTip hint={hint} isLoading hasUserActed />)
      advance(LOADING_TIP_DELAY_MS)

      expect(getShows()).toEqual({ 'creation-tip': 2 })
    })

    it('does not count a show in the debug mode', () => {
      ;(useHintsDebugMode as jest.Mock).mockReturnValue([true, jest.fn()])
      setup()

      advance(LOADING_TIP_DELAY_MS)

      expect(isTipVisible()).toBe(true)
      expect(getShows()).toEqual({})
    })
  })
})
