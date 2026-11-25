import { fireEvent, render, screen } from '@/tests/test-utils'
import ExecuteChecklist from '../index'

const PRIVATE_RPC_LABEL = 'My wallet sends this transaction through a private RPC'

describe('ExecuteChecklist', () => {
  it('requires the private RPC confirmation on a public mempool chain', () => {
    const onChange = jest.fn()
    render(<ExecuteChecklist chainId="1" onChange={onChange} />)

    expect(onChange).toHaveBeenLastCalledWith(false)

    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    expect(onChange).toHaveBeenLastCalledWith(true)

    fireEvent.click(screen.getByLabelText(PRIVATE_RPC_LABEL))
    expect(onChange).toHaveBeenLastCalledWith(false)
  })

  it('allows execution right away on other chains', () => {
    const onChange = jest.fn()
    render(<ExecuteChecklist chainId="10" onChange={onChange} />)

    expect(onChange).toHaveBeenLastCalledWith(true)
    expect(onChange).not.toHaveBeenCalledWith(false)
    expect(screen.queryByLabelText(PRIVATE_RPC_LABEL)).not.toBeInTheDocument()
  })

  it('marks its root as hidden from session recordings', () => {
    const { container } = render(<ExecuteChecklist chainId="1" onChange={jest.fn()} />)

    expect(container.firstChild).toHaveAttribute('data-dd-privacy', 'hidden')
  })
})
