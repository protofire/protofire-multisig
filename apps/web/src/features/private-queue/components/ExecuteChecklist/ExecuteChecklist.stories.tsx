import type { Meta, StoryObj } from '@storybook/react'
import { fn } from '@storybook/test'
import ExecuteChecklist from './index'

const meta = {
  title: 'Features/PrivateQueue/ExecuteChecklist',
  component: ExecuteChecklist,
  args: { onChange: fn() },
  tags: ['autodocs'],
} satisfies Meta<typeof ExecuteChecklist>

export default meta
type Story = StoryObj<typeof meta>

export const PublicMempool: Story = {
  args: { chainId: '1' },
}

export const NoPublicMempool: Story = {
  args: { chainId: '10' },
}
