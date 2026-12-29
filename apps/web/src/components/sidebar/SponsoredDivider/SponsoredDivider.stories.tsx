import type { Meta, StoryObj } from '@storybook/react'
import { mswLoader } from 'msw-storybook-addon'
import { createMockStory } from '@/stories/mocks'
import SponsoredDivider from './index'

const setup = createMockStory()

const meta = {
  title: 'Components/Sidebar/SponsoredDivider',
  component: SponsoredDivider,
  loaders: [mswLoader],
  parameters: { layout: 'centered', ...setup.parameters },
  decorators: [setup.decorator],
  render: () => (
    <div style={{ width: 230 }}>
      <SponsoredDivider />
    </div>
  ),
  tags: ['autodocs'],
} satisfies Meta<typeof SponsoredDivider>

export default meta
type Story = StoryObj<typeof meta>

export const EthereumClassic: Story = {
  parameters: {
    nextjs: { appDirectory: true, navigation: { segments: [['chain', 'etc']] } },
  },
}

export const OtherNetwork: Story = {}
