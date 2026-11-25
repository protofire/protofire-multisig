import type { Meta, StoryObj } from '@storybook/react'
import { withMockProvider } from '@/storybook/preview'
import MultisigMcpPage from './MultisigMcpPage'

const meta = {
  title: 'Components/MultisigMcp/MultisigMcpPage',
  component: MultisigMcpPage,
  decorators: [withMockProvider()],
  parameters: { layout: 'padded' },
  tags: ['autodocs'],
} satisfies Meta<typeof MultisigMcpPage>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
