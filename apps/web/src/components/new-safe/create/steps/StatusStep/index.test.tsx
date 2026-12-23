import { useEffect } from 'react'
import { faker } from '@faker-js/faker'
import { act, render } from '@/tests/test-utils'
import { chainBuilder } from '@/tests/builders/chains'
import { SafeCreationEvent, safeCreationDispatch } from '@/features/counterfactual/services'
import * as useChains from '@/hooks/useChains'
import type { NewSafeFormData } from '@/components/new-safe/create'
import { PayMethod } from '@safe-global/utils/features/counterfactual/types'
import { CreateSafeStatus } from '.'

const SAFE_ADDRESS = faker.finance.ethereumAddress()

let mockIsTipVisible = false
const mockSlotProps = jest.fn()

jest.mock('@/features/__core__', () => ({
  ...jest.requireActual('@/features/__core__'),
  useLoadFeature: () => ({
    LoadingTipSlot: (props: { isLoading: boolean; onVisibleChange?: (isVisible: boolean) => void }) => {
      mockSlotProps(props)
      const { onVisibleChange } = props
      useEffect(() => {
        onVisibleChange?.(mockIsTipVisible)
      })
      return null
    },
  }),
}))

jest.mock('./useUndeployedSafe', () => ({ __esModule: true, default: () => [SAFE_ADDRESS, undefined] }))

const renderStatus = (push: jest.Mock) => {
  const props = {
    data: {} as NewSafeFormData,
    onSubmit: jest.fn(),
    onBack: jest.fn(),
    setStep: jest.fn(),
  }
  const view = render(<CreateSafeStatus {...props} />, { routerProps: { push } })
  return { rerender: () => view.rerender(<CreateSafeStatus {...props} />) }
}

const dispatchSuccess = () =>
  act(() =>
    safeCreationDispatch(SafeCreationEvent.SUCCESS, {
      groupKey: '',
      safeAddress: SAFE_ADDRESS,
      type: PayMethod.PayNow,
      chainId: '1',
    }),
  )

const dispatchIndexed = () =>
  act(() => safeCreationDispatch(SafeCreationEvent.INDEXED, { groupKey: '', safeAddress: SAFE_ADDRESS, chainId: '1' }))

const lastSlotProps = () => mockSlotProps.mock.lastCall?.[0]

describe('CreateSafeStatus', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockIsTipVisible = false
    jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(chainBuilder().with({ chainId: '1' }).build())
  })

  it('marks the creation as loading until the Safe is created', () => {
    renderStatus(jest.fn())
    expect(lastSlotProps()).toMatchObject({ isLoading: true, hasUserActed: true })

    dispatchSuccess()
    expect(lastSlotProps()).toMatchObject({ isLoading: false })
  })

  it('redirects right away when no loading tip is visible', () => {
    const push = jest.fn()
    renderStatus(push)

    dispatchSuccess()

    expect(push).toHaveBeenCalledTimes(1)
  })

  it('waits for a visible loading tip to hide before redirecting', () => {
    mockIsTipVisible = true
    const push = jest.fn()
    const { rerender } = renderStatus(push)

    dispatchSuccess()
    expect(push).not.toHaveBeenCalled()

    mockIsTipVisible = false
    rerender()

    expect(push).toHaveBeenCalled()
  })

  it('still redirects when the Safe is indexed while the loading tip is visible', () => {
    mockIsTipVisible = true
    const push = jest.fn()
    const { rerender } = renderStatus(push)

    dispatchSuccess()
    dispatchIndexed()
    expect(push).not.toHaveBeenCalled()

    mockIsTipVisible = false
    rerender()

    expect(push).toHaveBeenCalledTimes(1)
  })
})
