import { render, screen } from '@/tests/test-utils'
import * as useTxQueue from '@/hooks/useTxQueue'
import BatchExecuteButton from '../index'

describe('BatchExecuteButton', () => {
  beforeEach(() => {
    jest.spyOn(useTxQueue, 'default').mockReturnValue({ page: { results: [] }, loading: false })
  })

  afterEach(() => jest.restoreAllMocks())

  it('shows a disabled button when nothing can be batched', () => {
    render(<BatchExecuteButton />)

    expect(screen.getByRole('button', { name: 'Bulk execute' })).toBeDisabled()
  })

  it('hides the button when nothing can be batched and hideWhenDisabled is set', () => {
    render(<BatchExecuteButton hideWhenDisabled />)

    expect(screen.queryByRole('button', { name: /Bulk execute/ })).not.toBeInTheDocument()
  })
})
