import type { Meta, StoryObj } from '@storybook/react'
import { createMockStory } from '@/stories/mocks'
import PrivateRpcBanner from './index'

const setup = createMockStory({ scenario: 'efSafe', layout: 'paper' })

const meta = {
  title: 'Features/PrivateQueue/PrivateRpcBanner',
  component: PrivateRpcBanner,
  parameters: { ...setup.parameters },
  decorators: [setup.decorator],
  args: { chainId: '1' },
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateRpcBanner>

export default meta
type Story = StoryObj<typeof meta>

export const NoCustomRpc: Story = {}
