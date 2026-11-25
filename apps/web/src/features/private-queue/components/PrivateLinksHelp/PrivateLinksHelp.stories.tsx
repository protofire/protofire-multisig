import type { Meta, StoryObj } from '@storybook/react'
import PrivateLinksHelp from './index'

const meta = {
  title: 'Features/PrivateQueue/PrivateLinksHelp',
  component: PrivateLinksHelp,
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateLinksHelp>

export default meta
type Story = StoryObj<typeof meta>

export const Collapsed: Story = {}

export const Expanded: Story = {
  args: { defaultExpanded: true },
}
