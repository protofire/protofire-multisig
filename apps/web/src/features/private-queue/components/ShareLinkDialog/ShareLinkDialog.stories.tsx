import type { Meta, StoryObj } from '@storybook/react'
import { fn } from '@storybook/test'
import { faker } from '@faker-js/faker'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import { createMockStory } from '@/stories/mocks'
import type { PrivateTxRecord } from '../../types'
import ShareLinkDialog from './index'

// Seed faker for deterministic visual regression tests
faker.seed(701)

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

const fakeHex = (bytes: number) => faker.string.hexadecimal({ length: bytes * 2, casing: 'lower' })
const fakeAddress = () => checksumAddress(faker.finance.ethereumAddress())

const safeAddress = fakeAddress()
const recipient = fakeAddress()
const signer = faker.finance.ethereumAddress()
const safeTxHash = fakeHex(32)
const signature = `${fakeHex(64)}1b`
const largeCalldata = fakeHex(6_000)

const buildRecord = (data = '0x'): PrivateTxRecord => ({
  chainId: '1',
  safeAddress,
  safeVersion: '1.4.1',
  safeTxHash,
  tx: {
    to: recipient,
    value: '1000000000000000000',
    data,
    operation: 0,
    safeTxGas: '0',
    baseGas: '0',
    gasPrice: '0',
    gasToken: ZERO_ADDRESS,
    refundReceiver: ZERO_ADDRESS,
    nonce: 7,
  },
  signatures: { [signer]: signature },
  createdAt: 0,
})

const setup = createMockStory({ scenario: 'efSafe' })

const meta = {
  title: 'Features/PrivateQueue/ShareLinkDialog',
  component: ShareLinkDialog,
  parameters: { ...setup.parameters },
  decorators: [setup.decorator],
  args: { open: true, onClose: fn() },
  tags: ['autodocs'],
} satisfies Meta<typeof ShareLinkDialog>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: { record: buildRecord() },
}

export const TooLongForMessengers: Story = {
  args: { record: buildRecord(largeCalldata) },
}
