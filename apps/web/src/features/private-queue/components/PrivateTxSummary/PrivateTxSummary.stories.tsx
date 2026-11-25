import type { Meta, StoryObj } from '@storybook/react'
import { Interface } from 'ethers'
import { faker } from '@faker-js/faker'
import { encodeMultiSendData } from '@safe-global/protocol-kit/dist/src/utils'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import { createMockStory } from '@/stories/mocks'
import type { PrivateSafeTxData } from '../../types'
import PrivateTxSummary from './index'

// Seed faker for deterministic visual regression tests
faker.seed(702)

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'
const MULTI_SEND_CALL_ONLY_141 = '0x9641d764fc13c8B624c04430C7356C1C7C8102e2'

const fakeAddress = () => checksumAddress(faker.finance.ethereumAddress())

const token = fakeAddress()
const recipient = fakeAddress()
const untrustedTarget = fakeAddress()
const refundReceiver = fakeAddress()

const iface = new Interface(['function transfer(address to, uint256 value)', 'function multiSend(bytes transactions)'])

const transferData = (value: bigint) => iface.encodeFunctionData('transfer', [recipient, value])

const multiSendData = (operations: Array<0 | 1>) =>
  iface.encodeFunctionData('multiSend', [
    encodeMultiSendData(
      operations.map((operation, index) => ({
        to: token,
        value: '0',
        data: transferData(BigInt(index + 1)),
        operation,
      })),
    ),
  ])

const buildTx = (overrides: Partial<PrivateSafeTxData> = {}): PrivateSafeTxData => ({
  to: recipient,
  value: '1500000000000000000',
  data: '0x',
  operation: 0,
  safeTxGas: '0',
  baseGas: '0',
  gasPrice: '0',
  gasToken: ZERO_ADDRESS,
  refundReceiver: ZERO_ADDRESS,
  nonce: 12,
  ...overrides,
})

const setup = createMockStory({ scenario: 'efSafe', layout: 'paper' })

const meta = {
  title: 'Features/PrivateQueue/PrivateTxSummary',
  component: PrivateTxSummary,
  parameters: { ...setup.parameters },
  decorators: [setup.decorator],
  args: { chainId: '1', safeVersion: '1.4.1' },
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateTxSummary>

export default meta
type Story = StoryObj<typeof meta>

export const NativeTransfer: Story = {
  args: { tx: buildTx() },
}

export const TokenTransfer: Story = {
  args: { tx: buildTx({ to: token, value: '0', data: transferData(1_000_000n) }) },
}

export const OfficialMultiSendBatch: Story = {
  args: { tx: buildTx({ to: MULTI_SEND_CALL_ONLY_141, value: '0', operation: 1, data: multiSendData([0, 0]) }) },
}

export const UntrustedDelegateCall: Story = {
  args: { tx: buildTx({ to: untrustedTarget, value: '0', operation: 1, data: multiSendData([0, 1]) }) },
}

export const CalldataMismatch: Story = {
  args: { tx: buildTx({ to: token, value: '0', data: `${transferData(5n)}00` }) },
}

export const UnknownMethod: Story = {
  args: { tx: buildTx({ to: token, value: '0', data: '0xdeadbeef' }) },
}

export const GasRefund: Story = {
  args: { tx: buildTx({ safeTxGas: '50000', baseGas: '21000', gasPrice: '1000000000', refundReceiver }) },
}
