import type { Meta, StoryObj } from '@storybook/react'
import { withMockProvider } from '@/storybook/preview'
import MultisigMcpDialog from './MultisigMcpDialog'

const meta = {
  title: 'Components/MultisigMcp/MultisigMcpDialog',
  component: MultisigMcpDialog,
  decorators: [withMockProvider()],
  parameters: { layout: 'fullscreen' },
  tags: ['autodocs'],
  args: { open: true, onClose: () => {} },
} satisfies Meta<typeof MultisigMcpDialog>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
