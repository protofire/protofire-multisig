import type { Meta, StoryObj } from '@storybook/react'
import { withMockProvider } from '@/storybook/preview'
import DepositSteps from './index'

const meta = {
  title: 'Features/SimpleSwap/DepositSteps',
  component: DepositSteps,
  decorators: [withMockProvider()],
  parameters: {
    layout: 'padded',
  },
  tags: ['autodocs'],
} satisfies Meta<typeof DepositSteps>

export default meta
type Story = StoryObj<typeof meta>

export const Swap: Story = {
  args: { mode: 'swap' },
}

export const Bridge: Story = {
  args: { mode: 'bridge' },
}
