import { Interface, getAddress, solidityPacked } from 'ethers'
import { render, screen } from '@/tests/test-utils'
import * as useChains from '@/hooks/useChains'
import { chainBuilder } from '@/tests/builders/chains'
import type { PrivateSafeTxData } from '../../../types'
import PrivateTxSummary from '../index'

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const TOKEN = getAddress('0x6b175474e89094c44da98b954eedeac495271d0f')
const MULTI_SEND = getAddress('0x40a2accbd92bca938b02010e17a5b8929b49130d')
const RECIPIENT = getAddress('0x1111111111111111111111111111111111111111')
const MULTI_SEND_CALL_ONLY_141 = getAddress('0x9641d764fc13c8b624c04430c7356c1c7c8102e2')
const MULTI_SEND_141 = getAddress('0x38869bf66a61cf6bdb996a6ae40d5853fd43b526')
const UNEXPECTED_DELEGATE_CALL = 'Unexpected delegate call'
const MISMATCH_WARNING = 'The decoded data does not match the raw calldata. Do not sign unless you verified it.'

const iface = new Interface(['function transfer(address to, uint256 value)', 'function multiSend(bytes transactions)'])

const transferData = (value: bigint) => iface.encodeFunctionData('transfer', [RECIPIENT, value])

const encodeMultiSend = (txs: Array<{ to: string; value: string; data: string; operation: 0 | 1 }>) =>
  iface.encodeFunctionData('multiSend', [
    `0x${txs
      .map((tx) =>
        solidityPacked(
          ['uint8', 'address', 'uint256', 'uint256', 'bytes'],
          [tx.operation, tx.to, tx.value, (tx.data.length - 2) / 2, tx.data],
        ).slice(2),
      )
      .join('')}`,
  ])

const buildTx = (overrides: Partial<PrivateSafeTxData> = {}): PrivateSafeTxData => ({
  to: TOKEN,
  value: '0',
  data: transferData(5n),
  operation: 0,
  safeTxGas: '0',
  baseGas: '0',
  gasPrice: '0',
  gasToken: ZERO_ADDRESS,
  refundReceiver: ZERO_ADDRESS,
  nonce: 12,
  ...overrides,
})

describe('PrivateTxSummary', () => {
  beforeEach(() => {
    const chain = chainBuilder()
      .with({ chainId: '1', shortName: 'eth' })
      .with({ nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18, logoUri: '' } })
      .build()
    const otherChain = chainBuilder()
      .with({ chainId: '137', shortName: 'matic' })
      .with({ nativeCurrency: { name: 'Polygon', symbol: 'POL', decimals: 18, logoUri: '' } })
      .build()
    jest.spyOn(useChains, 'useCurrentChain').mockReturnValue(otherChain)
    jest.spyOn(useChains, 'useChain').mockImplementation((chainId) => (chainId === '1' ? chain : otherChain))
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  it('shows the recipient, value, operation, nonce and decoded call', () => {
    render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ value: '1500000000000000000' })} />)

    expect(screen.getByText(TOKEN)).toBeInTheDocument()
    expect(screen.getByText('1.5 ETH')).toBeInTheDocument()
    expect(screen.getByText('Call')).toBeInTheDocument()
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('transfer')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.queryByText(MISMATCH_WARNING)).not.toBeInTheDocument()
    expect(screen.queryByText('Unexpected delegate call')).not.toBeInTheDocument()
  })

  it('shows the delegate call warning for operation 1', () => {
    render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ operation: 1 })} />)

    expect(screen.getByText('Delegate call')).toBeInTheDocument()
    expect(screen.getByText('Unexpected delegate call')).toBeInTheDocument()
  })

  it('warns when the top-level calldata does not re-encode', () => {
    render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ data: `${transferData(5n)}00` })} />)

    expect(screen.getByText(MISMATCH_WARNING)).toBeInTheDocument()
  })

  it('warns when an inner MultiSend call does not re-encode', () => {
    const data = encodeMultiSend([
      { to: TOKEN, value: '0', data: transferData(1n), operation: 0 },
      { to: TOKEN, value: '0', data: `${transferData(2n)}00`, operation: 0 },
    ])

    render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ to: MULTI_SEND, operation: 1, data })} />)

    expect(screen.getAllByText('transfer')).toHaveLength(2)
    expect(screen.getByText(MISMATCH_WARNING)).toBeInTheDocument()
  })

  describe('delegate call trust', () => {
    const batch = (operations: Array<0 | 1>) =>
      encodeMultiSend(operations.map((operation) => ({ to: TOKEN, value: '0', data: transferData(1n), operation })))
    const UNOFFICIAL_BATCH_WARNING =
      'This transaction looks like a batch but does not go through an official MultiSend contract. The listed calls may not be what it executes.'

    it.each([
      ['a non-official target', TOKEN, 0],
      ['an official MultiSend called without a delegate call', MULTI_SEND_CALL_ONLY_141, 0],
      ['a non-official delegate call target', TOKEN, 1],
    ] as const)('warns about a batch sent to %s', (_, to, operation) => {
      render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ to, operation, data: batch([0, 0]) })} />)

      expect(screen.getByText('Batch of 2 calls')).toBeInTheDocument()
      expect(screen.getByText(UNOFFICIAL_BATCH_WARNING)).toBeInTheDocument()
    })

    it('does not warn about a batch delegate-called on an official MultiSend', () => {
      render(
        <PrivateTxSummary
          chainId="1"
          safeVersion="1.4.1"
          tx={buildTx({ to: MULTI_SEND_CALL_ONLY_141, operation: 1, data: batch([0, 0]) })}
        />,
      )

      expect(screen.queryByText(UNOFFICIAL_BATCH_WARNING)).not.toBeInTheDocument()
    })

    it('trusts an official MultiSendCallOnly batch for the chain and Safe version', () => {
      render(
        <PrivateTxSummary
          chainId="1"
          safeVersion="1.4.1"
          tx={buildTx({ to: MULTI_SEND_CALL_ONLY_141, operation: 1, data: batch([0, 0]) })}
        />,
      )

      expect(screen.queryByText(UNEXPECTED_DELEGATE_CALL)).not.toBeInTheDocument()
      expect(screen.getByTestId('delegate-call-warning')).toBeInTheDocument()
    })

    it('trusts an official MultiSend batch of plain calls with an L2 Safe version', () => {
      render(
        <PrivateTxSummary
          chainId="1"
          safeVersion="1.4.1+L2"
          tx={buildTx({ to: MULTI_SEND_141, operation: 1, data: batch([0]) })}
        />,
      )

      expect(screen.queryByText(UNEXPECTED_DELEGATE_CALL)).not.toBeInTheDocument()
    })

    it('warns for a delegate call to a non-official target', () => {
      render(
        <PrivateTxSummary
          chainId="1"
          safeVersion="1.4.1"
          tx={buildTx({ to: TOKEN, operation: 1, data: batch([0]) })}
        />,
      )

      expect(screen.getByText(UNEXPECTED_DELEGATE_CALL)).toBeInTheDocument()
    })

    it('warns for an official MultiSend batch with an inner delegate call', () => {
      render(
        <PrivateTxSummary
          chainId="1"
          safeVersion="1.4.1"
          tx={buildTx({ to: MULTI_SEND_141, operation: 1, data: batch([0, 1]) })}
        />,
      )

      expect(screen.getByText(UNEXPECTED_DELEGATE_CALL)).toBeInTheDocument()
    })

    it('warns for an official MultiSend batch whose calldata does not re-encode', () => {
      const data = encodeMultiSend([{ to: TOKEN, value: '0', data: `${transferData(2n)}00`, operation: 0 }])

      render(
        <PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ to: MULTI_SEND_141, operation: 1, data })} />,
      )

      expect(screen.getByText(UNEXPECTED_DELEGATE_CALL)).toBeInTheDocument()
      expect(screen.getByText(MISMATCH_WARNING)).toBeInTheDocument()
    })

    it('warns when the MultiSend belongs to another Safe version or chain', () => {
      const tx = buildTx({ to: MULTI_SEND_141, operation: 1, data: batch([0]) })

      const { unmount } = render(<PrivateTxSummary chainId="1" safeVersion="1.3.0" tx={tx} />)
      expect(screen.getByText(UNEXPECTED_DELEGATE_CALL)).toBeInTheDocument()
      unmount()

      render(<PrivateTxSummary chainId="1" safeVersion={null} tx={tx} />)
      expect(screen.getByText(UNEXPECTED_DELEGATE_CALL)).toBeInTheDocument()
    })
  })

  describe('gas refund parameters', () => {
    const REFUND_WARNING =
      'This transaction pays a gas refund from the Safe. Do not sign unless you expect this refund and its receiver.'
    const REFUNDER = getAddress('0x2222222222222222222222222222222222222222')

    it('hides the gas parameters when they all have default values', () => {
      render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx()} />)

      expect(screen.queryByText('SafeTxGas')).not.toBeInTheDocument()
      expect(screen.queryByText('RefundReceiver')).not.toBeInTheDocument()
      expect(screen.queryByText(REFUND_WARNING)).not.toBeInTheDocument()
    })

    it('shows non-default gas limits without a refund warning', () => {
      render(
        <PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ safeTxGas: '50000', baseGas: '21000' })} />,
      )

      expect(screen.getByText('SafeTxGas')).toBeInTheDocument()
      expect(screen.getByText('50000')).toBeInTheDocument()
      expect(screen.getByText('BaseGas')).toBeInTheDocument()
      expect(screen.getByText('21000')).toBeInTheDocument()
      expect(screen.getByText('GasPrice')).toBeInTheDocument()
      expect(screen.queryByText(REFUND_WARNING)).not.toBeInTheDocument()
    })

    it('shows the refund parameters and warns when the Safe pays a gas refund', () => {
      render(
        <PrivateTxSummary
          chainId="1"
          safeVersion="1.4.1"
          tx={buildTx({ gasPrice: '1000000000', gasToken: TOKEN, refundReceiver: REFUNDER })}
        />,
      )

      expect(screen.getByText(REFUND_WARNING)).toBeInTheDocument()
      expect(screen.getByText('1000000000')).toBeInTheDocument()
      expect(screen.getByText('GasToken')).toBeInTheDocument()
      expect(screen.getByText('RefundReceiver')).toBeInTheDocument()
      expect(screen.getByText(REFUNDER)).toBeInTheDocument()
    })

    it.each([
      ['a refund receiver', { refundReceiver: REFUNDER }],
      ['a gas token', { gasToken: TOKEN }],
      ['a gas price', { gasPrice: '1' }],
    ])('warns for %s alone', (_, overrides) => {
      render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx(overrides)} />)

      expect(screen.getByText(REFUND_WARNING)).toBeInTheDocument()
    })
  })

  it('shows unknown calls by selector', () => {
    render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx({ data: '0xdeadbeef' })} />)

    expect(screen.getByText('Unknown method 0xdeadbeef')).toBeInTheDocument()
  })

  it('marks its root as hidden from session recordings', () => {
    render(<PrivateTxSummary chainId="1" safeVersion="1.4.1" tx={buildTx()} />)

    expect(screen.getByTestId('private-tx-summary')).toHaveAttribute('data-dd-privacy', 'hidden')
  })
})
