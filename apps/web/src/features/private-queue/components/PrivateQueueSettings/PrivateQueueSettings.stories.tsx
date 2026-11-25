import type { Meta, StoryObj } from '@storybook/react'
import { mswLoader } from 'msw-storybook-addon'
import { createMockStory } from '@/stories/mocks'
import { storyPrivateQueueState } from '../../testing/storyFixtures'
import PrivateQueueSettings from './index'

const meta = {
  title: 'Features/PrivateQueue/PrivateQueueSettings',
  component: PrivateQueueSettings,
  loaders: [mswLoader],
  tags: ['autodocs'],
} satisfies Meta<typeof PrivateQueueSettings>

export default meta
type Story = StoryObj<typeof meta>

export const Off: Story = (() => {
  const setup = createMockStory({ scenario: 'efSafe', layout: 'paper' })
  return { parameters: { ...setup.parameters }, decorators: [setup.decorator] }
})()

export const On: Story = (() => {
  const setup = createMockStory({
    scenario: 'efSafe',
    layout: 'paper',
    store: { privateQueue: storyPrivateQueueState([]) },
  })
  return { parameters: { ...setup.parameters }, decorators: [setup.decorator] }
})()
