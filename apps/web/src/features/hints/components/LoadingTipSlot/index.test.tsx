import { act, render, screen } from '@/tests/test-utils'
import { LOADING_TIP_DELAY_MS } from '../../constants'
import { useExecutedTxSignals } from '../../hooks/useExecutedTxSignals'
import { useHint } from '../../hooks/useHint'
import { recordLoadingTipShown } from '../../services/hintStorage'
import { HintPlacement, type ExecutedTxSignal, type Hint } from '../../types'
import LoadingTipSlot from '.'

jest.mock('../../hooks/useHint', () => ({ useHint: jest.fn() }))
jest.mock('../../hooks/useExecutedTxSignals', () => ({ useExecutedTxSignals: jest.fn() }))
jest.mock('../../services/hintStorage', () => ({
  ...jest.requireActual('../../services/hintStorage'),
  recordLoadingTipShown: jest.fn(),
}))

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

const otherHint: Hint = { ...hint, id: 'exec-batching', title: 'Other title', body: 'Other body' }

const renderSlot = () =>
  render(<LoadingTipSlot placement={HintPlacement.SAFE_CREATION_LOADING} isLoading hasUserActed />)

describe('LoadingTipSlot', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.useFakeTimers()
    ;(useExecutedTxSignals as jest.Mock).mockReturnValue(undefined)
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('shows the selected hint for its placement after the loading delay', () => {
    ;(useHint as jest.Mock).mockReturnValue(hint)

    renderSlot()
    act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))

    expect(useHint).toHaveBeenCalledWith(HintPlacement.SAFE_CREATION_LOADING, { executedTx: undefined })
    expect(screen.getByTestId('loading-tip')).toHaveTextContent('Tip title')
  })

  it('renders nothing when no hint is selected (e.g. FEATURE_HINTS is off)', () => {
    ;(useHint as jest.Mock).mockReturnValue(undefined)

    renderSlot()
    act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS * 10))

    expect(screen.queryByTestId('loading-tip')).not.toBeInTheDocument()
  })

  it('passes the executed tx signals of its txId to the selection', () => {
    const signal: ExecutedTxSignal = { kind: 'transfer-out', recipientKnown: false }
    ;(useExecutedTxSignals as jest.Mock).mockReturnValue(signal)
    ;(useHint as jest.Mock).mockReturnValue(hint)

    render(<LoadingTipSlot placement={HintPlacement.TX_EXECUTION_LOADING} txId="multisig_0x1" isLoading hasUserActed />)

    expect(useExecutedTxSignals).toHaveBeenCalledWith('multisig_0x1')
    expect(useHint).toHaveBeenCalledWith(HintPlacement.TX_EXECUTION_LOADING, { executedTx: signal })
  })

  it('does not start the delay until a hint is selected', () => {
    ;(useHint as jest.Mock).mockReturnValue(undefined)
    const { rerender } = renderSlot()
    act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))
    ;(useHint as jest.Mock).mockReturnValue(hint)
    rerender(<LoadingTipSlot placement={HintPlacement.SAFE_CREATION_LOADING} isLoading hasUserActed />)
    expect(screen.queryByTestId('loading-tip')).not.toBeInTheDocument()

    act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))
    expect(screen.getByTestId('loading-tip')).toHaveTextContent('Tip title')
  })

  describe('lock', () => {
    const rerenderSlot = (rerender: ReturnType<typeof renderSlot>['rerender']) =>
      rerender(<LoadingTipSlot placement={HintPlacement.SAFE_CREATION_LOADING} isLoading hasUserActed />)

    it('keeps the first selected hint when the selection changes', () => {
      ;(useHint as jest.Mock).mockReturnValue(hint)
      const { rerender } = renderSlot()
      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))
      ;(useHint as jest.Mock).mockReturnValue(otherHint)
      rerenderSlot(rerender)

      expect(screen.getByTestId('loading-tip')).toHaveTextContent('Tip title')
    })

    it('keeps the first selected hint when the selection becomes empty', () => {
      ;(useHint as jest.Mock).mockReturnValue(hint)
      const { rerender } = renderSlot()
      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))
      ;(useHint as jest.Mock).mockReturnValue(undefined)
      rerenderSlot(rerender)

      expect(screen.getByTestId('loading-tip')).toHaveTextContent('Tip title')
    })

    it('follows the selection until the tip is visible', () => {
      ;(useHint as jest.Mock).mockReturnValue(undefined)
      const { rerender } = renderSlot()

      ;(useHint as jest.Mock).mockReturnValue(hint)
      rerenderSlot(rerender)
      ;(useHint as jest.Mock).mockReturnValue(otherHint)
      rerenderSlot(rerender)
      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))

      expect(screen.getByTestId('loading-tip')).toHaveTextContent('Other title')
    })

    it('records a show only for the tip that became visible', () => {
      ;(useHint as jest.Mock).mockReturnValue(hint)
      const { rerender } = renderSlot()
      act(() => jest.advanceTimersByTime(LOADING_TIP_DELAY_MS))
      ;(useHint as jest.Mock).mockReturnValue(otherHint)
      rerenderSlot(rerender)

      expect(recordLoadingTipShown).toHaveBeenCalledTimes(1)
      expect(recordLoadingTipShown).toHaveBeenCalledWith(expect.anything(), expect.anything(), hint.id)
    })
  })
})
