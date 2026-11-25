import type { Decorator, Meta, StoryObj } from '@storybook/react'
import { fn } from '@storybook/test'
import { mswLoader } from 'msw-storybook-addon'
import { faker } from '@faker-js/faker'
import { EthSafeTransaction } from '@safe-global/protocol-kit'
import { checksumAddress } from '@safe-global/utils/utils/addresses'
import type { SafeTransaction } from '@safe-global/types-kit'
import { SafeTxContext, type SafeTxContextParams } from '@/components/tx-flow/SafeTxProvider'
import { SafeShieldProvider } from '@/features/safe-shield/SafeShieldContext'
import { createMockStory } from '@/stories/mocks'
import PrivateTxReview from './index'

// Seed faker for deterministic visual regression tests
faker.seed(703)

const ZERO_ADDRESS = '0x0000000000000000000000000000000000000000'

const noop = () => {}

const safeTxContext = (safeTx?: SafeTransaction): SafeTxContextParams => ({
  safeTx,
  setSafeTx: noop,
  setSafeMessage: noop,
  setSafeTxError: noop,
  setNonce: noop,
  setNonceNeeded: noop,
  setSafeTxGas: noop,
  setTxOrigin: noop,
  isReadOnly: false,
})

const transferTx = new EthSafeTransaction({
  to: checksumAddress(faker.finance.ethereumAddress()),
  value: '1000000000000000000',
  data: '0x',
  operation: 0,
  safeTxGas: '0',
  baseGas: '0',
  gasPrice: '0',
  gasToken: ZERO_ADDRESS,
  refundReceiver: ZERO_ADDRESS,
  nonce: 0,
})

const withPrivateFlow = (safeTx?: SafeTransaction): Decorator => {
  const PrivateFlowDecorator: Decorator = (Story) => (
    <SafeTxContext.Provider value={safeTxContext(safeTx)}>
      <SafeShieldProvider isDisabled>
        <Story />
      </SafeShieldProvider>
    </SafeTxContext.Provider>
  )
  return PrivateFlowDecorator
}

const meta = {
  title: 'Features/PrivateQueue/PrivateTxReview',
  component: PrivateTxReview,
  loaders: [mswLoader],
  args: { onSubmit: fn() },
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateTxReview>

export default meta
type Story = StoryObj<typeof meta>

export const Owner: Story = (() => {
  const setup = createMockStory({ scenario: 'efSafe', wallet: 'owner', layout: 'paper' })
  return {
    parameters: { ...setup.parameters },
    decorators: [withPrivateFlow(transferTx), setup.decorator],
  }
})()

export const NonOwner: Story = (() => {
  const setup = createMockStory({ scenario: 'efSafe', wallet: 'nonOwner', layout: 'paper' })
  return {
    parameters: { ...setup.parameters },
    decorators: [withPrivateFlow(transferTx), setup.decorator],
  }
})()

export const Loading: Story = (() => {
  const setup = createMockStory({ scenario: 'efSafe', wallet: 'owner', layout: 'paper' })
  return {
    parameters: { ...setup.parameters },
    decorators: [withPrivateFlow(), setup.decorator],
  }
})()
