import type { Meta, StoryObj } from '@storybook/react'
import PrivateTxStatusChip from './index'

const meta = {
  title: 'Features/PrivateQueue/PrivateTxStatusChip',
  component: PrivateTxStatusChip,
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateTxStatusChip>

export default meta
type Story = StoryObj<typeof meta>

export const AwaitingSignatures: Story = { args: { status: 'awaiting-signatures' } }
export const Ready: Story = { args: { status: 'ready' } }
export const FutureNonce: Story = { args: { status: 'future-nonce' } }
export const Executed: Story = { args: { status: 'executed' } }
export const Outdated: Story = { args: { status: 'outdated' } }
